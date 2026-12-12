use std::{env, net::SocketAddr};
mod media;
mod portal;

use argon2::{
    password_hash::{rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use axum::{
    extract::{Path, State},
    http::{header, HeaderMap, HeaderValue, Method, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, patch, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sqlx::{postgres::PgPoolOptions, PgPool, Postgres, Transaction};
use tower_http::{cors::CorsLayer, trace::TraceLayer};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};
use uuid::Uuid;

const SESSION_SECONDS: i64 = 2_592_000;

#[derive(Clone)]
struct AppState {
    db: PgPool,
    cookie_secure: bool,
}
#[derive(Serialize)]
struct Status {
    status: &'static str,
}
#[derive(Serialize)]
struct Error {
    error: String,
}
struct ApiError(StatusCode, String);
type ApiResult<T> = Result<T, ApiError>;
impl ApiError {
    fn bad(message: impl Into<String>) -> Self {
        Self(StatusCode::BAD_REQUEST, message.into())
    }
    fn auth() -> Self {
        Self(StatusCode::UNAUTHORIZED, "Sign in required.".into())
    }
}
impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        (self.0, Json(Error { error: self.1 })).into_response()
    }
}

#[derive(Deserialize)]
struct Register {
    shop_name: String,
    state: String,
    display_name: String,
    email: String,
    password: String,
    phone: Option<String>,
}
#[derive(Deserialize)]
struct Login {
    email: String,
    password: String,
}
#[derive(Serialize)]
struct Account {
    mechanic_id: Uuid,
    shop_id: Uuid,
    display_name: String,
    shop_name: String,
}
#[derive(Clone)]
struct Mechanic {
    id: Uuid,
    shop_id: Uuid,
    display_name: String,
    shop_name: String,
}
#[derive(Deserialize)]
struct CreateJob {
    customer_id: Option<Uuid>,
    vehicle_id: Option<Uuid>,
    first_name: String,
    last_name: String,
    phone: String,
    email: Option<String>,
    year: i16,
    make: String,
    model: String,
    color: String,
    license_plate: String,
    vin: Option<String>,
    mileage: i32,
    requests: Vec<String>,
}
#[derive(Serialize)]
struct JobCreated {
    id: Uuid,
    number: i64,
}
#[derive(Serialize)]
struct JobSummary {
    id: Uuid,
    number: i64,
    customer: String,
    phone: String,
    vehicle: String,
    plate: String,
    status: String,
    received_at: String,
    waiting_requests: i64,
    unread_messages: i64,
    archived: bool,
    customer_id: Uuid,
}
#[derive(Serialize)]
struct ProposalItem {
    description: String,
    total_cents: i32,
}
#[derive(Serialize)]
struct ProposalDetail {
    id: Uuid,
    status: String,
    customer_approval_required: bool,
    subtotal_cents: i32,
    items: Vec<ProposalItem>,
}
#[derive(Serialize)]
struct RequestService {
    id: Uuid,
    title: String,
    status: String,
}
#[derive(Serialize)]
struct RequestDetail {
    id: Uuid,
    description: String,
    services: Vec<RequestService>,
}
#[derive(Serialize)]
struct ServiceDetail {
    id: Uuid,
    title: String,
    description: Option<String>,
    origin: String,
    status: String,
    request_ids: Vec<Uuid>,
    proposal: Option<ProposalDetail>,
}
#[derive(Serialize)]
struct JobDetail {
    id: Uuid,
    number: i64,
    customer: String,
    phone: String,
    email: Option<String>,
    vehicle: String,
    color: String,
    plate: String,
    mileage: i32,
    status: String,
    requests: Vec<RequestDetail>,
    services: Vec<ServiceDetail>,
}
#[derive(Deserialize)]
struct Part {
    description: String,
    quantity: i32,
    unit_cents: i32,
}
#[derive(Deserialize)]
struct CreateService {
    #[serde(default)]
    parts: Vec<Part>,
    title: String,
    description: Option<String>,
    origin: String,
    labor_description: String,
    labor_cents: i32,
    customer_approval_required: bool,
    #[serde(default)]
    request_ids: Vec<Uuid>,
}
#[derive(Deserialize)]
struct UpdateServiceStatus {
    proposal_id: Option<Uuid>,
    source: Option<String>,
    status: String,
}
#[derive(Serialize)]
struct ServiceStatus {
    status: String,
}

fn digest(value: &str) -> String {
    format!("{:x}", Sha256::digest(value.as_bytes()))
}
fn require(value: &str, label: &str) -> ApiResult<()> {
    if value.trim().is_empty() {
        Err(ApiError::bad(format!("{label} is required.")))
    } else {
        Ok(())
    }
}
fn cookie(token: &str, secure: bool) -> HeaderValue {
    let security = if secure { "; Secure" } else { "" };
    HeaderValue::from_str(&format!("shopline_session={token}; HttpOnly; Path=/; SameSite=Lax; Max-Age={SESSION_SECONDS}{security}")).expect("valid cookie")
}
fn cleared_cookie(secure: bool) -> HeaderValue {
    let security = if secure { "; Secure" } else { "" };
    HeaderValue::from_str(&format!(
        "shopline_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0{security}"
    ))
    .expect("valid cookie")
}
fn read_cookie(headers: &HeaderMap) -> Option<&str> {
    headers
        .get(header::COOKIE)?
        .to_str()
        .ok()?
        .split(';')
        .find_map(|item| item.trim().strip_prefix("shopline_session="))
}
async fn new_session(
    tx: &mut Transaction<'_, Postgres>,
    mechanic_id: Uuid,
) -> Result<String, sqlx::Error> {
    let token = Uuid::new_v4().to_string();
    sqlx::query("INSERT INTO mechanic_sessions (mechanic_id, token_digest, expires_at) VALUES ($1, $2, now() + interval '30 days')").bind(mechanic_id).bind(digest(&token)).execute(&mut **tx).await?;
    Ok(token)
}
async fn actor(headers: &HeaderMap, state: &AppState) -> ApiResult<Mechanic> {
    let token = read_cookie(headers).ok_or_else(ApiError::auth)?;
    let row = sqlx::query_as::<_, (Uuid, Uuid, String, String)>("SELECT m.id, m.shop_id, m.display_name, s.name FROM mechanic_sessions ms JOIN mechanics m ON m.id = ms.mechanic_id JOIN shops s ON s.id = m.shop_id WHERE ms.token_digest = $1 AND ms.revoked_at IS NULL AND ms.expires_at > now() AND m.archived_at IS NULL AND s.archived_at IS NULL").bind(digest(token)).fetch_optional(&state.db).await.map_err(|_| ApiError::auth())?.ok_or_else(ApiError::auth)?;
    Ok(Mechanic {
        id: row.0,
        shop_id: row.1,
        display_name: row.2,
        shop_name: row.3,
    })
}
fn account(mechanic: Mechanic) -> Account {
    Account {
        mechanic_id: mechanic.id,
        shop_id: mechanic.shop_id,
        display_name: mechanic.display_name,
        shop_name: mechanic.shop_name,
    }
}

async fn healthz() -> Json<Status> {
    Json(Status { status: "ok" })
}
async fn readyz(State(state): State<AppState>) -> impl IntoResponse {
    match sqlx::query_scalar::<_, i32>("SELECT 1")
        .fetch_one(&state.db)
        .await
    {
        Ok(_) => (StatusCode::OK, Json(Status { status: "ready" })).into_response(),
        Err(_) => (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(Status {
                status: "unavailable",
            }),
        )
            .into_response(),
    }
}
async fn register(
    State(state): State<AppState>,
    Json(input): Json<Register>,
) -> ApiResult<(HeaderMap, Json<Account>)> {
    require(&input.shop_name, "Shop name")?;
    require(&input.display_name, "Name")?;
    require(&input.email, "Email")?;
    if input.state.trim().len() != 2 {
        return Err(ApiError::bad("State must be a two-letter code."));
    }
    if input.password.len() < 12 {
        return Err(ApiError::bad("Password must be at least 12 characters."));
    }
    let password_hash = Argon2::default()
        .hash_password(input.password.as_bytes(), &SaltString::generate(&mut OsRng))
        .map_err(|_| {
            ApiError(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Could not secure password.".into(),
            )
        })?
        .to_string();
    let mut tx = state.db.begin().await.map_err(|_| {
        ApiError(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not create account.".into(),
        )
    })?;
    let shop_id: Uuid =
        sqlx::query_scalar("INSERT INTO shops (name, state) VALUES ($1, $2) RETURNING id")
            .bind(input.shop_name.trim())
            .bind(input.state.trim().to_uppercase())
            .fetch_one(&mut *tx)
            .await
            .map_err(|_| ApiError::bad("Could not create shop."))?;
    let mechanic_id: Uuid = sqlx::query_scalar("INSERT INTO mechanics (shop_id, email, password_hash, display_name, phone, email_verified_at) VALUES ($1, $2, $3, $4, $5, now()) RETURNING id").bind(shop_id).bind(input.email.trim().to_lowercase()).bind(password_hash).bind(input.display_name.trim()).bind(input.phone.as_deref()).fetch_one(&mut *tx).await.map_err(|_| ApiError::bad("That email is already in use."))?;
    let token = new_session(&mut tx, mechanic_id).await.map_err(|_| {
        ApiError(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not start session.".into(),
        )
    })?;
    tx.commit().await.map_err(|_| {
        ApiError(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not create account.".into(),
        )
    })?;
    let mut headers = HeaderMap::new();
    headers.insert(header::SET_COOKIE, cookie(&token, state.cookie_secure));
    Ok((
        headers,
        Json(Account {
            mechanic_id,
            shop_id,
            display_name: input.display_name,
            shop_name: input.shop_name,
        }),
    ))
}
async fn login(
    State(state): State<AppState>,
    Json(input): Json<Login>,
) -> ApiResult<(HeaderMap, Json<Account>)> {
    let row = sqlx::query_as::<_, (Uuid, Uuid, String, String, String)>("SELECT m.id, m.shop_id, m.display_name, s.name, m.password_hash FROM mechanics m JOIN shops s ON s.id = m.shop_id WHERE m.email = $1 AND m.archived_at IS NULL AND s.archived_at IS NULL").bind(input.email.trim().to_lowercase()).fetch_optional(&state.db).await.map_err(|_| ApiError::auth())?.ok_or_else(ApiError::auth)?;
    if Argon2::default()
        .verify_password(
            input.password.as_bytes(),
            &PasswordHash::new(&row.4).map_err(|_| ApiError::auth())?,
        )
        .is_err()
    {
        return Err(ApiError::auth());
    }
    let mut tx = state.db.begin().await.map_err(|_| {
        ApiError(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not start session.".into(),
        )
    })?;
    let token = new_session(&mut tx, row.0).await.map_err(|_| {
        ApiError(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not start session.".into(),
        )
    })?;
    tx.commit().await.map_err(|_| {
        ApiError(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not start session.".into(),
        )
    })?;
    let mut headers = HeaderMap::new();
    headers.insert(header::SET_COOKIE, cookie(&token, state.cookie_secure));
    Ok((
        headers,
        Json(Account {
            mechanic_id: row.0,
            shop_id: row.1,
            display_name: row.2,
            shop_name: row.3,
        }),
    ))
}
async fn me(State(state): State<AppState>, headers: HeaderMap) -> ApiResult<Json<Account>> {
    Ok(Json(account(actor(&headers, &state).await?)))
}
async fn logout(State(state): State<AppState>, headers: HeaderMap) -> (HeaderMap, Json<Status>) {
    if let Some(token) = read_cookie(&headers) {
        let _ =
            sqlx::query("UPDATE mechanic_sessions SET revoked_at = now() WHERE token_digest = $1")
                .bind(digest(token))
                .execute(&state.db)
                .await;
    }
    let mut response_headers = HeaderMap::new();
    response_headers.insert(header::SET_COOKIE, cleared_cookie(state.cookie_secure));
    (response_headers, Json(Status { status: "ok" }))
}
async fn dashboard(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> ApiResult<Json<Vec<JobSummary>>> {
    let mechanic = actor(&headers, &state).await?;
    let rows = sqlx::query_as::<_, (Uuid, i64, String, String, String, String, String, String, i64, i64, bool, Uuid)>("SELECT j.id, j.number, c.first_name || ' ' || c.last_name, c.phone, v.year::text || ' ' || v.make || ' ' || v.model, v.license_plate, CASE WHEN j.status='OPEN' AND EXISTS (SELECT 1 FROM services waiting_service WHERE waiting_service.job_id = j.id AND waiting_service.status = 'WAITING_FOR_CUSTOMER') THEN 'WAITING_FOR_CUSTOMER' ELSE j.status::text END, j.received_at::text, (SELECT COUNT(DISTINCT sr.job_request_id) FROM service_requests sr JOIN services waiting_service ON waiting_service.id = sr.service_id WHERE j.status='OPEN' AND waiting_service.job_id = j.id AND waiting_service.status = 'WAITING_FOR_CUSTOMER'), (SELECT count(*) FROM job_messages m WHERE m.job_id=j.id AND m.sender='CUSTOMER' AND m.read_by_mechanic_at IS NULL), j.archived_at IS NOT NULL, j.customer_id FROM jobs j JOIN customers c ON c.id = j.customer_id JOIN vehicles v ON v.id = j.vehicle_id WHERE j.shop_id = $1 ORDER BY j.updated_at DESC").bind(mechanic.shop_id).fetch_all(&state.db).await.map_err(|_| ApiError(StatusCode::INTERNAL_SERVER_ERROR, "Could not load jobs.".into()))?;
    Ok(Json(
        rows.into_iter()
            .map(|r| JobSummary {
                id: r.0,
                number: r.1,
                customer: r.2,
                phone: r.3,
                vehicle: r.4,
                plate: r.5,
                status: r.6,
                received_at: r.7,
                waiting_requests: r.8,
                unread_messages: r.9,
                archived: r.10,
                customer_id: r.11,
            })
            .collect(),
    ))
}
async fn job_detail(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(job_id): Path<Uuid>,
) -> ApiResult<Json<JobDetail>> {
    let mechanic = actor(&headers, &state).await?;
    let job = sqlx::query_as::<_, (Uuid, i64, String, String, Option<String>, String, String, String, i32, String)>("SELECT j.id, j.number, c.first_name || ' ' || c.last_name, c.phone, c.email, v.year::text || ' ' || v.make || ' ' || v.model, v.color, v.license_plate, j.mileage, j.status::text FROM jobs j JOIN customers c ON c.id=j.customer_id JOIN vehicles v ON v.id=j.vehicle_id WHERE j.id=$1 AND j.shop_id=$2 AND j.archived_at IS NULL").bind(job_id).bind(mechanic.shop_id).fetch_optional(&state.db).await.map_err(|_| ApiError(StatusCode::INTERNAL_SERVER_ERROR, "Could not load job.".into()))?.ok_or_else(|| ApiError(StatusCode::NOT_FOUND, "Job not found.".into()))?;
    let request_rows = sqlx::query_as::<_, (Uuid, String)>(
        "SELECT id,description FROM job_requests WHERE job_id=$1 ORDER BY position",
    )
    .bind(job_id)
    .fetch_all(&state.db)
    .await
    .map_err(|_| {
        ApiError(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not load job.".into(),
        )
    })?;
    let mut requests = Vec::with_capacity(request_rows.len());
    for request in request_rows {
        let services = sqlx::query_as::<_, (Uuid, String, String)>("SELECT s.id,s.title,s.status::text FROM service_requests sr JOIN services s ON s.id=sr.service_id WHERE sr.job_request_id=$1 ORDER BY s.created_at").bind(request.0).fetch_all(&state.db).await.map_err(|_| ApiError(StatusCode::INTERNAL_SERVER_ERROR, "Could not load job.".into()))?.into_iter().map(|service| RequestService { id:service.0, title:service.1, status:service.2 }).collect();
        requests.push(RequestDetail {
            id: request.0,
            description: request.1,
            services,
        });
    }
    let rows = sqlx::query_as::<_, (Uuid, String, Option<String>, String, String, Option<Uuid>, Option<String>, Option<bool>, Option<i32>)>("SELECT s.id, s.title, s.description, s.origin::text, s.status::text, p.id, p.status::text, p.customer_approval_required, p.subtotal_cents FROM services s LEFT JOIN LATERAL (SELECT id,status,customer_approval_required,subtotal_cents FROM proposals WHERE service_id=s.id ORDER BY version DESC LIMIT 1) p ON true WHERE s.job_id=$1 ORDER BY s.created_at").bind(job_id).fetch_all(&state.db).await.map_err(|_| ApiError(StatusCode::INTERNAL_SERVER_ERROR, "Could not load services.".into()))?;
    let mut services = Vec::with_capacity(rows.len());
    for row in rows {
        let proposal = match row.5 {
            Some(proposal_id) => {
                let items = sqlx::query_as::<_, (String, i32)>("SELECT description,total_cents FROM proposal_items WHERE proposal_id=$1 ORDER BY position").bind(proposal_id).fetch_all(&state.db).await.map_err(|_| ApiError(StatusCode::INTERNAL_SERVER_ERROR, "Could not load proposal.".into()))?.into_iter().map(|item| ProposalItem { description:item.0, total_cents:item.1 }).collect();
                Some(ProposalDetail {
                    id: proposal_id,
                    status: row.6.unwrap_or_default(),
                    customer_approval_required: row.7.unwrap_or(true),
                    subtotal_cents: row.8.unwrap_or(0),
                    items,
                })
            }
            None => None,
        };
        let request_ids = sqlx::query_scalar::<_, Uuid>(
            "SELECT job_request_id FROM service_requests WHERE service_id=$1",
        )
        .bind(row.0)
        .fetch_all(&state.db)
        .await
        .map_err(|_| {
            ApiError(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Could not load services.".into(),
            )
        })?;
        services.push(ServiceDetail {
            id: row.0,
            title: row.1,
            description: row.2,
            origin: row.3,
            status: row.4,
            request_ids,
            proposal,
        });
    }
    Ok(Json(JobDetail {
        id: job.0,
        number: job.1,
        customer: job.2,
        phone: job.3,
        email: job.4,
        vehicle: job.5,
        color: job.6,
        plate: job.7,
        mileage: job.8,
        status: job.9,
        requests,
        services,
    }))
}
async fn create_service(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(job_id): Path<Uuid>,
    Json(input): Json<CreateService>,
) -> ApiResult<(StatusCode, Json<ServiceDetail>)> {
    let mechanic = actor(&headers, &state).await?;
    require(&input.title, "Service title")?;
    require(&input.labor_description, "Labor description")?;
    if !matches!(input.origin.as_str(), "REQUESTED" | "DISCOVERED") {
        return Err(ApiError::bad("Service origin is invalid."));
    }
    if input.labor_cents < 0 {
        return Err(ApiError::bad("Price cannot be negative."));
    }
    let mut tx = state.db.begin().await.map_err(|_| {
        ApiError(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not create service.".into(),
        )
    })?;
    let exists = sqlx::query_scalar::<_, bool>("SELECT EXISTS(SELECT 1 FROM jobs WHERE id=$1 AND shop_id=$2 AND archived_at IS NULL AND status='OPEN' FOR UPDATE)").bind(job_id).bind(mechanic.shop_id).fetch_one(&mut *tx).await.map_err(|_| ApiError(StatusCode::INTERNAL_SERVER_ERROR, "Could not create service.".into()))?;
    if !exists {
        return Err(ApiError(StatusCode::NOT_FOUND, "Job not found.".into()));
    }
    let already_linked = sqlx::query_scalar::<_, bool>(
        "SELECT EXISTS(SELECT 1 FROM service_requests WHERE job_request_id=ANY($1))",
    )
    .bind(&input.request_ids)
    .fetch_one(&mut *tx)
    .await
    .map_err(portal::db_error)?;
    if already_linked {
        return Err(ApiError(
            StatusCode::CONFLICT,
            "Request already has a service.".into(),
        ));
    }
    let parts_total = input.parts.iter().try_fold(0i32, |sum, item| {
        require(&item.description, "Part description")?;
        if item.quantity < 1 || item.unit_cents < 0 {
            return Err(ApiError::bad("Invalid part price or quantity."));
        }
        item.unit_cents
            .checked_mul(item.quantity)
            .and_then(|v| v.checked_add(sum))
            .ok_or_else(|| ApiError::bad("Parts total too large."))
    })?;
    let subtotal = input
        .labor_cents
        .checked_add(parts_total)
        .ok_or_else(|| ApiError::bad("Quote total too large."))?;
    let service_status = if input.customer_approval_required {
        "WAITING_FOR_CUSTOMER"
    } else {
        "APPROVED"
    };
    let service_id: Uuid = sqlx::query_scalar("INSERT INTO services (job_id,title,description,origin,status) VALUES ($1,$2,$3,$4::service_origin,$5::service_status) RETURNING id").bind(job_id).bind(input.title.trim()).bind(input.description.as_deref().filter(|v| !v.trim().is_empty())).bind(&input.origin).bind(service_status).fetch_one(&mut *tx).await.map_err(|_| ApiError(StatusCode::INTERNAL_SERVER_ERROR, "Could not create service.".into()))?;
    let proposal_status = if input.customer_approval_required {
        "PENDING"
    } else {
        "APPROVED"
    };
    let proposal_id: Uuid = sqlx::query_scalar("INSERT INTO proposals (service_id,version,status,customer_approval_required,subtotal_cents,authorization_statement,created_by_mechanic_id) SELECT $1,1,$2::proposal_status,$3,$4,authorization_statement,$5 FROM shops WHERE id=$6 RETURNING id").bind(service_id).bind(proposal_status).bind(input.customer_approval_required).bind(subtotal).bind(mechanic.id).bind(mechanic.shop_id).fetch_one(&mut *tx).await.map_err(|_| ApiError(StatusCode::INTERNAL_SERVER_ERROR, "Could not create proposal.".into()))?;
    sqlx::query("INSERT INTO proposal_items (proposal_id,kind,description,quantity,unit_price_cents,total_cents,position) VALUES ($1,'LABOR',$2,1,$3,$3,0)").bind(proposal_id).bind(input.labor_description.trim()).bind(input.labor_cents).execute(&mut *tx).await.map_err(|_| ApiError(StatusCode::INTERNAL_SERVER_ERROR, "Could not create proposal item.".into()))?;
    let mut proposal_items = vec![ProposalItem {
        description: input.labor_description.trim().into(),
        total_cents: input.labor_cents,
    }];
    for (index, part) in input.parts.iter().enumerate() {
        let cents = part.unit_cents * part.quantity;
        sqlx::query("INSERT INTO proposal_items(proposal_id,kind,description,quantity,unit_price_cents,total_cents,position) VALUES($1,'PART',$2,$3::int,$4,$5,$6)")
            .bind(proposal_id).bind(part.description.trim()).bind(part.quantity).bind(part.unit_cents).bind(cents).bind((index+1) as i32).execute(&mut *tx).await.map_err(portal::db_error)?;
        proposal_items.push(ProposalItem {
            description: part.description.trim().into(),
            total_cents: cents,
        });
    }
    for request_id in &input.request_ids {
        // A single transaction keeps the service and its request links together.
        let linked = sqlx::query("INSERT INTO service_requests (service_id,job_request_id) SELECT $1,id FROM job_requests WHERE id=$2 AND job_id=$3").bind(service_id).bind(request_id).bind(job_id).execute(&mut *tx).await.map_err(|_| ApiError(StatusCode::INTERNAL_SERVER_ERROR, "Could not link customer request.".into()))?;
        if linked.rows_affected() != 1 {
            return Err(ApiError::bad(
                "A selected customer request does not belong to this job.",
            ));
        }
    }
    if !input.customer_approval_required {
        sqlx::query("INSERT INTO proposal_decisions (proposal_id,decision,actor,recorded_by_mechanic_id,authorization_statement) SELECT id,'APPROVED','MECHANIC',$2,authorization_statement FROM proposals WHERE id=$1").bind(proposal_id).bind(mechanic.id).execute(&mut *tx).await.map_err(|_| ApiError(StatusCode::INTERNAL_SERVER_ERROR, "Could not record authorization.".into()))?;
    }
    sqlx::query("UPDATE jobs SET updated_at=now() WHERE id=$1")
        .bind(job_id)
        .execute(&mut *tx)
        .await
        .map_err(|_| {
            ApiError(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Could not create service.".into(),
            )
        })?;
    tx.commit().await.map_err(|_| {
        ApiError(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not create service.".into(),
        )
    })?;
    Ok((
        StatusCode::CREATED,
        Json(ServiceDetail {
            id: service_id,
            title: input.title.trim().into(),
            description: input.description.filter(|v| !v.trim().is_empty()),
            origin: input.origin,
            status: service_status.into(),
            request_ids: input.request_ids,
            proposal: Some(ProposalDetail {
                id: proposal_id,
                status: proposal_status.into(),
                customer_approval_required: input.customer_approval_required,
                subtotal_cents: subtotal,
                items: proposal_items,
            }),
        }),
    ))
}
async fn update_service_status(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(service_id): Path<Uuid>,
    Json(input): Json<UpdateServiceStatus>,
) -> ApiResult<Json<ServiceStatus>> {
    let mechanic = actor(&headers, &state).await?;
    if !matches!(
        input.status.as_str(),
        "OPEN" | "WAITING_FOR_CUSTOMER" | "APPROVED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED"
    ) {
        return Err(ApiError::bad("Service status is invalid."));
    }
    let mut tx = state.db.begin().await.map_err(|_| {
        ApiError(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not update service.".into(),
        )
    })?;
    let job_id = sqlx::query_scalar::<_, Uuid>("SELECT s.job_id FROM services s JOIN jobs j ON j.id=s.job_id WHERE s.id=$1 AND j.shop_id=$2 AND j.archived_at IS NULL AND j.status='OPEN' FOR UPDATE OF j").bind(service_id).bind(mechanic.shop_id).fetch_optional(&mut *tx).await.map_err(|_| ApiError(StatusCode::INTERNAL_SERVER_ERROR, "Could not update service.".into()))?.ok_or_else(|| ApiError(StatusCode::NOT_FOUND, "Service not found.".into()))?;
    if matches!(
        input.status.as_str(),
        "APPROVED" | "IN_PROGRESS" | "COMPLETED"
    ) {
        // The job lock serializes revisions and customer decisions with this check.
        let (proposal, status, statement): (Uuid, String, String) = sqlx::query_as(
            "SELECT id, status::text, authorization_statement FROM proposals
             WHERE service_id=$1 ORDER BY version DESC LIMIT 1",
        )
        .bind(service_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(portal::db_error)?
        .ok_or_else(|| ApiError::bad("This service needs an estimate."))?;

        if input.proposal_id.is_some_and(|id| id != proposal) {
            return Err(ApiError(
                StatusCode::CONFLICT,
                "Estimate changed. Refresh the job.".into(),
            ));
        }
        if status == "PENDING" && input.status == "APPROVED" {
            let source = input
                .source
                .as_deref()
                .filter(|s| matches!(*s, "PHONE" | "IN_PERSON" | "CHAT"))
                .ok_or_else(|| ApiError::bad("Choose how the customer approved this estimate."))?;
            if input.proposal_id != Some(proposal) {
                return Err(ApiError::bad("Select the estimate to approve."));
            }
            sqlx::query("UPDATE proposals SET status='APPROVED' WHERE id=$1")
                .bind(proposal)
                .execute(&mut *tx)
                .await
                .map_err(portal::db_error)?;
            sqlx::query(
                "INSERT INTO proposal_decisions
                 (proposal_id,decision,actor,recorded_by_mechanic_id,authorization_statement,source)
                 VALUES ($1,'APPROVED','MECHANIC',$2,$3,$4::decision_source)",
            )
            .bind(proposal)
            .bind(mechanic.id)
            .bind(statement)
            .bind(source)
            .execute(&mut *tx)
            .await
            .map_err(portal::db_error)?;
        } else if status != "APPROVED" {
            return Err(ApiError::bad(
                "Approve the current estimate before starting work.",
            ));
        }
    } else if input.status == "CANCELLED" {
        sqlx::query(
            "UPDATE proposals SET status='SUPERSEDED' WHERE service_id=$1 AND status='PENDING'",
        )
        .bind(service_id)
        .execute(&mut *tx)
        .await
        .map_err(|_| {
            ApiError(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Could not cancel proposal.".into(),
            )
        })?;
    }
    sqlx::query("UPDATE services SET status=$2::service_status, completed_at=CASE WHEN $2='COMPLETED' AND completed_at IS NULL THEN now() ELSE completed_at END, cancelled_at=CASE WHEN $2='CANCELLED' AND cancelled_at IS NULL THEN now() ELSE cancelled_at END WHERE id=$1").bind(service_id).bind(&input.status).execute(&mut *tx).await.map_err(|_| ApiError(StatusCode::INTERNAL_SERVER_ERROR, "Could not update service.".into()))?;
    sqlx::query("UPDATE jobs SET updated_at=now() WHERE id=$1")
        .bind(job_id)
        .execute(&mut *tx)
        .await
        .map_err(|_| {
            ApiError(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Could not update service.".into(),
            )
        })?;
    tx.commit().await.map_err(|_| {
        ApiError(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not update service.".into(),
        )
    })?;
    Ok(Json(ServiceStatus {
        status: input.status,
    }))
}
async fn create_job(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<CreateJob>,
) -> ApiResult<(StatusCode, Json<JobCreated>)> {
    let mechanic = actor(&headers, &state).await?;
    for (value, label) in [
        (&input.first_name, "First name"),
        (&input.last_name, "Last name"),
        (&input.phone, "Phone"),
        (&input.make, "Vehicle make"),
        (&input.model, "Vehicle model"),
        (&input.color, "Vehicle color"),
        (&input.license_plate, "License plate"),
    ] {
        require(value, label)?;
    }
    if input.requests.iter().all(|r| r.trim().is_empty()) {
        return Err(ApiError::bad("Add at least one customer request."));
    }
    let mut tx = state.db.begin().await.map_err(|_| {
        ApiError(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not create job.".into(),
        )
    })?;
    let customer_id: Uuid = if let Some(id) = input.customer_id {
        sqlx::query_scalar(
            "SELECT id FROM customers WHERE id=$1 AND shop_id=$2 AND archived_at IS NULL",
        )
        .bind(id)
        .bind(mechanic.shop_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(portal::db_error)?
        .ok_or_else(|| ApiError::bad("Customer unavailable."))?
    } else {
        sqlx::query_scalar("INSERT INTO customers (shop_id, first_name, last_name, phone, email) VALUES ($1,$2,$3,$4,$5) RETURNING id").bind(mechanic.shop_id).bind(input.first_name.trim()).bind(input.last_name.trim()).bind(input.phone.trim()).bind(input.email.as_deref()).fetch_one(&mut *tx).await.map_err(|_| ApiError(StatusCode::INTERNAL_SERVER_ERROR,"Could not create customer.".into()))?
    };
    let vehicle_id: Uuid = if let Some(id) = input.vehicle_id {
        sqlx::query_scalar("SELECT id FROM vehicles WHERE id=$1 AND customer_id=$2 AND shop_id=$3 AND archived_at IS NULL").bind(id).bind(customer_id).bind(mechanic.shop_id).fetch_optional(&mut *tx).await.map_err(portal::db_error)?.ok_or_else(||ApiError::bad("Vehicle unavailable."))?
    } else {
        sqlx::query_scalar("INSERT INTO vehicles (shop_id,customer_id,year,make,model,color,license_plate,vin) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id").bind(mechanic.shop_id).bind(customer_id).bind(input.year).bind(input.make.trim()).bind(input.model.trim()).bind(input.color.trim()).bind(input.license_plate.trim()).bind(input.vin.as_deref()).fetch_one(&mut *tx).await.map_err(|_| ApiError(StatusCode::INTERNAL_SERVER_ERROR,"Could not create vehicle.".into()))?
    };
    let number: i64 = sqlx::query_scalar("UPDATE shops SET next_job_number=next_job_number+1, updated_at=now() WHERE id=$1 RETURNING next_job_number-1").bind(mechanic.shop_id).fetch_one(&mut *tx).await.map_err(|_| ApiError(StatusCode::INTERNAL_SERVER_ERROR,"Could not number job.".into()))?;
    let job_id: Uuid = sqlx::query_scalar("INSERT INTO jobs (shop_id,number,customer_id,vehicle_id,mileage) VALUES ($1,$2,$3,$4,$5) RETURNING id").bind(mechanic.shop_id).bind(number).bind(customer_id).bind(vehicle_id).bind(input.mileage).fetch_one(&mut *tx).await.map_err(|_| ApiError(StatusCode::INTERNAL_SERVER_ERROR,"Could not create job.".into()))?;
    for (index, request) in input
        .requests
        .iter()
        .filter(|r| !r.trim().is_empty())
        .enumerate()
    {
        sqlx::query("INSERT INTO job_requests (job_id,description,position) VALUES ($1,$2,$3)")
            .bind(job_id)
            .bind(request.trim())
            .bind(index as i16)
            .execute(&mut *tx)
            .await
            .map_err(|_| {
                ApiError(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "Could not save request.".into(),
                )
            })?;
    }
    tx.commit().await.map_err(|_| {
        ApiError(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not create job.".into(),
        )
    })?;
    Ok((StatusCode::CREATED, Json(JobCreated { id: job_id, number })))
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    dotenvy::dotenv().ok();
    tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "shopline_api=info,tower_http=info".into()),
        )
        .with(tracing_subscriber::fmt::layer())
        .init();
    let db = PgPoolOptions::new()
        .max_connections(10)
        .connect(&env::var("DATABASE_URL").expect("DATABASE_URL must be set"))
        .await?;
    sqlx::migrate!("./migrations").run(&db).await?;
    if env::var("MIGRATE_ONLY").as_deref() == Ok("true") {
        return Ok(());
    }
    let cookie_secure = env::var("COOKIE_SECURE")
        .map(|v| v != "false")
        .unwrap_or(true);
    let frontend_origin = env::var("FRONTEND_ORIGIN")
        .unwrap_or_else(|_| "http://localhost:5173".into())
        .parse::<HeaderValue>()?;
    let cors = CorsLayer::new()
        .allow_origin(frontend_origin)
        .allow_credentials(true)
        .allow_methods([Method::GET, Method::POST, Method::PATCH, Method::DELETE])
        .allow_headers([
            header::CONTENT_TYPE,
            header::HeaderName::from_static("x-job-access"),
        ]);
    let routes = portal::routes();
    #[cfg(debug_assertions)]
    let routes = routes.merge(portal::debug_routes());
    let app = routes
        .route("/healthz", get(healthz))
        .route("/readyz", get(readyz))
        .route("/api/v1/auth/register", post(register))
        .route("/api/v1/auth/login", post(login))
        .route("/api/v1/auth/logout", post(logout))
        .route("/api/v1/auth/me", get(me))
        .route("/api/v1/dashboard", get(dashboard))
        .route("/api/v1/jobs", post(create_job))
        .route("/api/v1/jobs/{job_id}", get(job_detail))
        .route("/api/v1/jobs/{job_id}/services", post(create_service))
        .route(
            "/api/v1/services/{service_id}/status",
            patch(update_service_status),
        )
        .with_state(AppState { db, cookie_secure })
        .layer(cors)
        .layer(TraceLayer::new_for_http());
    let listener = tokio::net::TcpListener::bind(SocketAddr::from((
        [0, 0, 0, 0],
        env::var("PORT")
            .unwrap_or_else(|_| "8080".into())
            .parse::<u16>()?,
    )))
    .await?;
    axum::serve(listener, app).await?;
    Ok(())
}
