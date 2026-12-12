use super::*;
use serde_json::{json, Value};

pub(super) fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/v1/invoices", get(invoices))
        .route("/api/v1/team/invite", post(invite))
        .route("/api/v1/auth/recover", post(recover))
        .route("/api/v1/auth/claim", post(claim))
        .route("/api/v1/jobs/{id}/archive", post(archive))
        .route("/api/v1/settings", get(settings).post(save_settings))
        .route("/api/v1/jobs/{id}/updates", get(mechanic_updates))
        .route(
            "/api/v1/jobs/{id}/services/{service}/updates",
            post(publish).layer(axum::extract::DefaultBodyLimit::max(12 * 1024 * 1024)),
        )
        .route(
            "/api/v1/jobs/{id}/photos/{photo}",
            get(mechanic_photo).delete(remove_photo),
        )
        .route("/api/v1/portal/photos/{photo}", get(customer_photo))
        .route("/api/v1/directory", get(directory))
        .route("/api/v1/jobs/{id}/invoice", get(bill).post(save_bill))
        .route(
            "/api/v1/jobs/{id}/proposals/{proposal}/revision",
            post(revise),
        )
        .route("/api/v1/jobs/{id}/access", post(issue))
        .route(
            "/api/v1/jobs/{id}/messages",
            get(mechanic_messages).post(mechanic_send),
        )
        .route("/api/v1/portal", get(view))
        .route("/api/v1/portal/messages", post(customer_send))
        .route("/api/v1/portal/proposals/{id}", post(decide))
}

async fn directory(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> ApiResult<Json<Vec<Value>>> {
    let mechanic = actor(&headers, &state).await?;
    let rows=sqlx::query_scalar("SELECT jsonb_build_object('id',c.id,'first_name',first_name,'last_name',last_name,'email',email,'phone',phone,'vehicles',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',v.id,'year',year,'make',make,'model',model,'color',color,'plate',license_plate,'vin',vin) ORDER BY make,model) FROM vehicles v WHERE v.customer_id=c.id AND v.shop_id=c.shop_id AND v.archived_at IS NULL),'[]')) FROM customers c WHERE c.shop_id=$1 AND c.archived_at IS NULL ORDER BY last_name,first_name")
        .bind(mechanic.shop_id).fetch_all(&state.db).await.map_err(db_error)?;
    Ok(Json(rows))
}
pub(super) fn db_error(error: sqlx::Error) -> ApiError {
    tracing::error!(%error, "Job operation failed");
    ApiError(
        StatusCode::INTERNAL_SERVER_ERROR,
        "Could not load or save this job.".into(),
    )
}
fn missing() -> ApiError {
    ApiError(StatusCode::NOT_FOUND, "Job unavailable.".into())
}
async fn invoices(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> ApiResult<Json<Vec<Value>>> {
    let m = actor(&headers, &state).await?;
    Ok(Json(sqlx::query_scalar("SELECT jsonb_build_object('job',j.id,'number',i.number,'customer',concat_ws(' ',c.first_name,c.last_name),'status',i.status,'payment',i.payment_status,'total',i.total_cents) FROM invoices i JOIN jobs j ON j.id=i.job_id JOIN customers c ON c.id=j.customer_id WHERE j.shop_id=$1 AND j.archived_at IS NULL ORDER BY i.number DESC").bind(m.shop_id).fetch_all(&state.db).await.map_err(db_error)?))
}
#[cfg(debug_assertions)]
pub(super) fn debug_routes() -> Router<AppState> {
    if env::var("SHOPLINE_DEBUG_RESET").as_deref() == Ok("true") {
        Router::new().route("/api/v1/dev/reset", post(reset))
    } else {
        Router::new()
    }
}
#[cfg(debug_assertions)]
#[derive(Deserialize)]
struct Reset {
    confirmation: String,
}
#[cfg(debug_assertions)]
async fn reset(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<Reset>,
) -> ApiResult<Json<Value>> {
    let m = actor(&headers, &state).await?;
    if input.confirmation != "RESET JOB DATA" {
        return Err(ApiError::bad("Type RESET JOB DATA to confirm."));
    }
    let mut tx = state.db.begin().await.map_err(db_error)?;
    sqlx::query("SELECT id FROM shops WHERE id=$1 FOR UPDATE")
        .bind(m.shop_id)
        .execute(&mut *tx)
        .await
        .map_err(db_error)?;
    for statement in [
        "DELETE FROM proposal_decisions WHERE proposal_id IN (SELECT p.id FROM proposals p JOIN services s ON s.id=p.service_id JOIN jobs j ON j.id=s.job_id WHERE j.shop_id=$1)",
        "DELETE FROM proposal_items WHERE proposal_id IN (SELECT p.id FROM proposals p JOIN services s ON s.id=p.service_id JOIN jobs j ON j.id=s.job_id WHERE j.shop_id=$1)",
        "DELETE FROM proposals WHERE service_id IN (SELECT s.id FROM services s JOIN jobs j ON j.id=s.job_id WHERE j.shop_id=$1)",
        "DELETE FROM update_photos WHERE update_id IN (SELECT u.id FROM service_updates u JOIN services s ON s.id=u.service_id JOIN jobs j ON j.id=s.job_id WHERE j.shop_id=$1)",
        "DELETE FROM service_updates WHERE service_id IN (SELECT s.id FROM services s JOIN jobs j ON j.id=s.job_id WHERE j.shop_id=$1)",
        "DELETE FROM services WHERE job_id IN (SELECT id FROM jobs WHERE shop_id=$1)",
        "DELETE FROM job_requests WHERE job_id IN (SELECT id FROM jobs WHERE shop_id=$1)",
        "DELETE FROM job_messages WHERE job_id IN (SELECT id FROM jobs WHERE shop_id=$1)",
        "DELETE FROM job_access_tokens WHERE job_id IN (SELECT id FROM jobs WHERE shop_id=$1)",
        "DELETE FROM invoices WHERE shop_id=$1","DELETE FROM jobs WHERE shop_id=$1",
        "DELETE FROM vehicles WHERE shop_id=$1","DELETE FROM customers WHERE shop_id=$1",
        "DELETE FROM notification_outbox WHERE shop_id=$1"
    ]{sqlx::query(statement).bind(m.shop_id).execute(&mut *tx).await.map_err(db_error)?;}
    tx.commit().await.map_err(db_error)?;
    Ok(Json(json!({"saved":true})))
}
#[derive(Deserialize)]
struct MailInput {
    email: String,
}
async fn invite(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<MailInput>,
) -> ApiResult<Json<Value>> {
    let m = actor(&headers, &state).await?;
    require(&input.email, "Email")?;
    let token = Uuid::new_v4().to_string();
    sqlx::query("INSERT INTO shop_tokens(token_digest,shop_id,email,purpose,expires_at) VALUES($1,$2,$3,'INVITE',now()+interval '24 hours')").bind(digest(&token)).bind(m.shop_id).bind(input.email.trim()).execute(&state.db).await.map_err(db_error)?;
    Ok(Json(json!({"token":token})))
}
async fn recover(
    State(state): State<AppState>,
    Json(input): Json<MailInput>,
) -> ApiResult<Json<Value>> {
    let token = Uuid::new_v4().to_string();
    let origin = env::var("FRONTEND_ORIGIN").unwrap_or_else(|_| "http://localhost:5173".into());
    let mut tx = state.db.begin().await.map_err(db_error)?;
    sqlx::query("WITH eligible AS (SELECT * FROM mechanics WHERE email=$1 AND archived_at IS NULL AND NOT EXISTS(SELECT 1 FROM shop_tokens WHERE email=$1 AND purpose='RESET' AND expires_at>now()-interval '1 minute'+interval '30 minutes')), issued AS (INSERT INTO shop_tokens(token_digest,shop_id,mechanic_id,email,purpose,expires_at) SELECT $2,shop_id,id,email,'RESET',now()+interval '30 minutes' FROM eligible RETURNING shop_id,email) INSERT INTO notification_outbox(shop_id,channel,destination,subject,body) SELECT shop_id,'EMAIL',email,'Shopline password reset',$3 FROM issued").bind(input.email.trim()).bind(digest(&token)).bind(format!("{origin}/account#{token}")).execute(&mut *tx).await.map_err(db_error)?;
    tx.commit().await.map_err(db_error)?;
    Ok(Json(json!({"saved":true})))
}
#[derive(Deserialize)]
struct Claim {
    token: String,
    password: String,
    display_name: String,
}
async fn claim(State(state): State<AppState>, Json(input): Json<Claim>) -> ApiResult<Json<Value>> {
    if input.password.len() < 12 {
        return Err(ApiError::bad("Use at least 12 characters."));
    }
    let mut tx = state.db.begin().await.map_err(db_error)?;
    let (shop,mechanic,email):(Uuid,Option<Uuid>,String)=sqlx::query_as("UPDATE shop_tokens SET used_at=now() WHERE token_digest=$1 AND used_at IS NULL AND expires_at>now() RETURNING shop_id,mechanic_id,email::text").bind(digest(&input.token)).fetch_optional(&mut *tx).await.map_err(db_error)?.ok_or_else(missing)?;
    let hash = Argon2::default()
        .hash_password(input.password.as_bytes(), &SaltString::generate(&mut OsRng))
        .map_err(|_| ApiError::bad("Could not secure password."))?
        .to_string();
    if let Some(id) = mechanic {
        sqlx::query("UPDATE mechanics SET password_hash=$2 WHERE id=$1")
            .bind(id)
            .bind(hash)
            .execute(&mut *tx)
            .await
            .map_err(db_error)?;
        sqlx::query("UPDATE mechanic_sessions SET revoked_at=now() WHERE mechanic_id=$1")
            .bind(id)
            .execute(&mut *tx)
            .await
            .map_err(db_error)?;
        sqlx::query(
            "UPDATE shop_tokens SET used_at=now() WHERE mechanic_id=$1 AND used_at IS NULL",
        )
        .bind(id)
        .execute(&mut *tx)
        .await
        .map_err(db_error)?;
    } else {
        require(&input.display_name, "Your name")?;
        sqlx::query(
            "INSERT INTO mechanics(shop_id,email,display_name,password_hash) VALUES($1,$2,$3,$4)",
        )
        .bind(shop)
        .bind(email)
        .bind(input.display_name.trim())
        .bind(hash)
        .execute(&mut *tx)
        .await
        .map_err(|_| ApiError::bad("Could not create mechanic account."))?;
    }
    tx.commit().await.map_err(db_error)?;
    Ok(Json(json!({"saved":true})))
}
async fn notify_mechanics(tx: &mut Tx<'_>, job: Uuid, event: &str) -> ApiResult<()> {
    sqlx::query("INSERT INTO notification_outbox(shop_id,channel,destination,subject,body) SELECT j.shop_id,ch,CASE WHEN ch='SMS' THEN m.phone ELSE m.email::text END,'Job update',concat('JOB-',j.number,' - ',$2::text) FROM jobs j JOIN mechanics m ON m.shop_id=j.shop_id CROSS JOIN LATERAL unnest(m.notification_channels) ch WHERE j.id=$1 AND m.archived_at IS NULL AND (ch='EMAIL' OR nullif(m.phone,'') IS NOT NULL)").bind(job).bind(event).execute(&mut **tx).await.map_err(db_error)?;
    Ok(())
}
#[derive(Deserialize)]
struct ArchiveAction {
    archived: bool,
}
async fn archive(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(job): Path<Uuid>,
    Json(input): Json<ArchiveAction>,
) -> ApiResult<Json<Value>> {
    let mechanic = actor(&headers, &state).await?;
    let result=sqlx::query("UPDATE jobs SET archived_at=CASE WHEN $3 THEN now() END WHERE id=$1 AND shop_id=$2 AND status<>'OPEN'").bind(job).bind(mechanic.shop_id).bind(input.archived).execute(&state.db).await.map_err(db_error)?;
    if result.rows_affected() != 1 {
        return Err(ApiError::bad("Close the job before archiving."));
    }
    Ok(Json(json!({"saved":true})))
}
async fn settings(State(state): State<AppState>, headers: HeaderMap) -> ApiResult<Json<Value>> {
    let m = actor(&headers, &state).await?;
    Ok(Json(sqlx::query_scalar("SELECT jsonb_build_object('name',s.name,'state',s.state,'rate',COALESCE(s.default_sales_tax_rate*100,(SELECT percent FROM state_tax_defaults WHERE state=s.state),0),'sms','SMS'=ANY(m.notification_channels),'email','EMAIL'=ANY(m.notification_channels),'phone',COALESCE(m.phone,'')) FROM shops s JOIN mechanics m ON m.shop_id=s.id WHERE m.id=$1").bind(m.id).fetch_one(&state.db).await.map_err(db_error)?))
}
#[derive(Deserialize)]
struct SettingsInput {
    name: String,
    state: String,
    rate: f64,
    sms: bool,
    email: bool,
    phone: String,
}
async fn save_settings(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<SettingsInput>,
) -> ApiResult<Json<Value>> {
    let m = actor(&headers, &state).await?;
    require(&input.name, "Shop name")?;
    if input.state.len() != 2
        || !input.state.bytes().all(|v| v.is_ascii_alphabetic())
        || !(0.0..100.0).contains(&input.rate)
    {
        return Err(ApiError::bad("Invalid state or tax rate."));
    }
    if input.sms {
        require(&input.phone, "SMS phone number")?;
    }
    let mut tx = state.db.begin().await.map_err(db_error)?;
    sqlx::query(
        "UPDATE shops SET name=$2,state=$3,default_sales_tax_rate=$4::float8::numeric WHERE id=$1",
    )
    .bind(m.shop_id)
    .bind(input.name.trim())
    .bind(input.state.to_uppercase())
    .bind(input.rate / 100.0)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    sqlx::query("UPDATE mechanics SET phone=$2,notification_channels=array_remove(ARRAY[CASE WHEN $3 THEN 'SMS'::notification_channel END,CASE WHEN $4 THEN 'EMAIL'::notification_channel END],NULL) WHERE id=$1").bind(m.id).bind(input.phone).bind(input.sms).bind(input.email).execute(&mut *tx).await.map_err(db_error)?;
    tx.commit().await.map_err(db_error)?;
    Ok(Json(json!({"saved":true})))
}
async fn updates(tx: &mut Tx<'_>, job: Uuid) -> ApiResult<Value> {
    sqlx::query_scalar("SELECT COALESCE(jsonb_agg(jsonb_build_object('id',u.id,'service',s.id,'title',s.title,'body',u.body,'at',u.created_at,'photos',(SELECT COALESCE(jsonb_agg(id),'[]') FROM update_photos WHERE update_id=u.id AND deleted_at IS NULL)) ORDER BY u.created_at),'[]') FROM service_updates u JOIN services s ON s.id=u.service_id WHERE s.job_id=$1").bind(job).fetch_one(&mut **tx).await.map_err(db_error)
}
async fn mechanic_updates(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(job): Path<Uuid>,
) -> ApiResult<Json<Value>> {
    let mechanic = actor(&headers, &state).await?;
    let mut tx = state.db.begin().await.map_err(db_error)?;
    owned(&mut tx, job, &mechanic).await?;
    Ok(Json(updates(&mut tx, job).await?))
}
#[derive(Deserialize)]
struct UpdateInput {
    body: String,
}
async fn publish(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path((job, service)): Path<(Uuid, Uuid)>,
    axum::extract::Query(input): axum::extract::Query<UpdateInput>,
    bytes: axum::body::Bytes,
) -> ApiResult<Json<Value>> {
    let mechanic = actor(&headers, &state).await?;
    if input.body.len() > 8000 || (input.body.trim().is_empty() && bytes.is_empty()) {
        return Err(ApiError::bad("Add an update or a photo."));
    }
    let mut tx = state.db.begin().await.map_err(db_error)?;
    if owned(&mut tx, job, &mechanic).await? != "OPEN" {
        return Err(ApiError::bad("Job is closed."));
    }
    let update:Uuid=sqlx::query_scalar("INSERT INTO service_updates(service_id,mechanic_id,body) SELECT id,$3,$4 FROM services WHERE id=$1 AND job_id=$2 RETURNING id").bind(service).bind(job).bind(mechanic.id).bind(input.body.trim()).fetch_optional(&mut *tx).await.map_err(db_error)?.ok_or_else(missing)?;
    if !bytes.is_empty() {
        let mime = if bytes.starts_with(&[255, 216, 255]) {
            "image/jpeg"
        } else if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
            "image/png"
        } else if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
            "image/webp"
        } else {
            return Err(ApiError::bad("Choose a JPEG, PNG or WebP photo."));
        };
        let remote = env::var_os("S3_BUCKET").is_some();
        let key = format!("{}/{}", if remote { "s3" } else { "local" }, Uuid::new_v4());
        let photo:Uuid=sqlx::query_scalar("INSERT INTO update_photos(update_id,storage_key,content_type,bytes) VALUES($1,$2,$3,$4) RETURNING id").bind(update).bind(&key).bind(mime).bind(bytes.len() as i64).fetch_one(&mut *tx).await.map_err(db_error)?;
        if remote {
            crate::media::transfer(key, Some(bytes.to_vec()))
                .await
                .map_err(|_| {
                    ApiError(
                        StatusCode::SERVICE_UNAVAILABLE,
                        "Photo storage unavailable.".into(),
                    )
                })?;
        } else {
            sqlx::query("INSERT INTO local_photo_content(photo_id,content) VALUES($1,$2)")
                .bind(photo)
                .bind(bytes.as_ref())
                .execute(&mut *tx)
                .await
                .map_err(db_error)?;
        }
    }
    tx.commit().await.map_err(db_error)?;
    Ok(Json(json!({"id":update})))
}
async fn photo(tx: &mut Tx<'_>, job: Uuid, id: Uuid) -> ApiResult<Response> {
    let (mime,key,local):(String,String,Option<Vec<u8>>)=sqlx::query_as("SELECT p.content_type,p.storage_key,b.content FROM update_photos p LEFT JOIN local_photo_content b ON b.photo_id=p.id JOIN service_updates u ON u.id=p.update_id JOIN services s ON s.id=u.service_id WHERE p.id=$1 AND s.job_id=$2 AND p.deleted_at IS NULL").bind(id).bind(job).fetch_optional(&mut **tx).await.map_err(db_error)?.ok_or_else(missing)?;
    let bytes = match local {
        Some(bytes) => bytes,
        None => crate::media::transfer(key, None).await.map_err(|_| {
            ApiError(
                StatusCode::SERVICE_UNAVAILABLE,
                "Photo storage unavailable.".into(),
            )
        })?,
    };
    Ok((
        [
            (header::CONTENT_TYPE, mime.as_str()),
            (header::CACHE_CONTROL, "private, no-store"),
        ],
        bytes,
    )
        .into_response())
}
async fn customer_photo(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> ApiResult<Response> {
    let mut tx = state.db.begin().await.map_err(db_error)?;
    let (job, _, _) = access(&mut tx, &headers).await?;
    photo(&mut tx, job, id).await
}
async fn mechanic_photo(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path((job, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Response> {
    let mechanic = actor(&headers, &state).await?;
    let mut tx = state.db.begin().await.map_err(db_error)?;
    owned(&mut tx, job, &mechanic).await?;
    photo(&mut tx, job, id).await
}
async fn remove_photo(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path((job, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<Value>> {
    let mechanic = actor(&headers, &state).await?;
    let mut tx = state.db.begin().await.map_err(db_error)?;
    if owned(&mut tx, job, &mechanic).await? != "OPEN" {
        return Err(ApiError::bad("Job is closed."));
    }
    sqlx::query("UPDATE update_photos p SET deleted_at=now(),deleted_by=$3 FROM service_updates u JOIN services s ON s.id=u.service_id WHERE p.update_id=u.id AND p.id=$1 AND s.job_id=$2 AND deleted_at IS NULL").bind(id).bind(job).bind(mechanic.id).execute(&mut *tx).await.map_err(db_error)?;
    tx.commit().await.map_err(db_error)?;
    Ok(Json(json!({"saved":true})))
}
#[derive(Deserialize)]
struct Revision {
    description: String,
    cents: i32,
}
async fn revise(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path((job, proposal)): Path<(Uuid, Uuid)>,
    Json(input): Json<Revision>,
) -> ApiResult<Json<Value>> {
    require(&input.description, "Item description")?;
    if input.cents < 0 {
        return Err(ApiError::bad("Price must be positive or zero."));
    }
    let mechanic = actor(&headers, &state).await?;
    let mut tx = state.db.begin().await.map_err(db_error)?;
    if owned(&mut tx, job, &mechanic).await? != "OPEN" {
        return Err(ApiError::bad("Job is closed."));
    }
    let (service,version,statement):(Uuid,i16,String)=sqlx::query_as("SELECT s.id,p.version,p.authorization_statement FROM proposals p JOIN services s ON s.id=p.service_id WHERE p.id=$1 AND s.job_id=$2 AND s.status NOT IN ('COMPLETED','CANCELLED') AND NOT EXISTS(SELECT 1 FROM proposals newer WHERE newer.service_id=s.id AND newer.version>p.version)")
        .bind(proposal).bind(job).fetch_optional(&mut *tx).await.map_err(db_error)?.ok_or_else(||ApiError::bad("Refresh the job before revising this proposal."))?;
    sqlx::query("UPDATE proposals SET status='SUPERSEDED' WHERE id=$1 AND status='PENDING'")
        .bind(proposal)
        .execute(&mut *tx)
        .await
        .map_err(db_error)?;
    let next:Uuid=sqlx::query_scalar("INSERT INTO proposals(service_id,version,subtotal_cents,authorization_statement,created_by_mechanic_id) VALUES($1,$2,$3,$4,$5) RETURNING id")
        .bind(service).bind(version.checked_add(1).ok_or_else(||ApiError::bad("Version limit reached."))?).bind(input.cents).bind(statement).bind(mechanic.id).fetch_one(&mut *tx).await.map_err(db_error)?;
    sqlx::query("INSERT INTO proposal_items(proposal_id,kind,description,total_cents,unit_price_cents,position) VALUES($1,'LABOR',$2,$3,$3,0)").bind(next).bind(input.description.trim()).bind(input.cents).execute(&mut *tx).await.map_err(db_error)?;
    sqlx::query("UPDATE services SET status='WAITING_FOR_CUSTOMER' WHERE id=$1")
        .bind(service)
        .execute(&mut *tx)
        .await
        .map_err(db_error)?;
    tx.commit().await.map_err(db_error)?;
    Ok(Json(json!({"id":next})))
}
async fn invoice(tx: &mut Tx<'_>, job: Uuid, public: bool) -> ApiResult<Value> {
    Ok(sqlx::query_scalar("SELECT jsonb_build_object('number',number,'status',status,'items',items,'subtotal',subtotal_cents,'tax',tax_cents,'total',total_cents,'payment',payment_status,'rate',COALESCE(sales_tax_rate,0)*100,'note',customer_note) FROM invoices WHERE job_id=$1 AND (NOT $2 OR status='FINALIZED')").bind(job).bind(public).fetch_optional(&mut **tx).await.map_err(db_error)?.unwrap_or(Value::Null))
}
async fn bill(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(job): Path<Uuid>,
) -> ApiResult<Json<Value>> {
    let mechanic = actor(&headers, &state).await?;
    let mut tx = state.db.begin().await.map_err(db_error)?;
    owned(&mut tx, job, &mechanic).await?;
    Ok(Json(invoice(&mut tx, job, false).await?))
}
#[derive(Deserialize)]
struct BillAction {
    action: String,
    tax_percent: Option<f64>,
    note: Option<String>,
    method: Option<String>,
}
async fn save_bill(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(job): Path<Uuid>,
    Json(input): Json<BillAction>,
) -> ApiResult<Json<Value>> {
    let mechanic = actor(&headers, &state).await?;
    let mut tx = state.db.begin().await.map_err(db_error)?;
    let status = owned(&mut tx, job, &mechanic).await?;
    let current = invoice(&mut tx, job, false).await?;
    match input.action.as_str() {
        "draft" | "finalize" if status == "OPEN" && current["status"] != "FINALIZED" => {
            let rate = input.tax_percent.unwrap_or(0.0);
            if !(0.0..=100.0).contains(&rate) {
                return Err(ApiError::bad("Invalid tax rate."));
            }
            let (items,subtotal):(Value,i64)=sqlx::query_as("SELECT COALESCE(jsonb_agg(jsonb_build_object('description',s.title,'cents',p.subtotal_cents) ORDER BY s.created_at),'[]'),COALESCE(sum(p.subtotal_cents),0)::bigint FROM services s JOIN LATERAL (SELECT subtotal_cents,status FROM proposals WHERE service_id=s.id ORDER BY version DESC LIMIT 1) p ON p.status='APPROVED' WHERE s.job_id=$1 AND s.status='COMPLETED'")
                .bind(job).fetch_one(&mut *tx).await.map_err(db_error)?;
            let tax = (subtotal as f64 * rate / 100.0).round() as i64;
            let total = i32::try_from(subtotal + tax)
                .map_err(|_| ApiError::bad("Invoice total is too large."))?;
            let number = if let Some(number) = current["number"].as_i64() {
                number
            } else {
                sqlx::query_scalar("UPDATE shops SET next_invoice_number=next_invoice_number+1 WHERE id=$1 RETURNING next_invoice_number-1").bind(mechanic.shop_id).fetch_one(&mut *tx).await.map_err(db_error)?
            };
            sqlx::query("INSERT INTO invoices(job_id,shop_id,number,items,subtotal_cents,tax_cents,total_cents,apply_sales_tax,sales_tax_rate,customer_note) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::float8::numeric,$10) ON CONFLICT(job_id) DO UPDATE SET items=excluded.items,subtotal_cents=excluded.subtotal_cents,tax_cents=excluded.tax_cents,total_cents=excluded.total_cents,apply_sales_tax=excluded.apply_sales_tax,sales_tax_rate=excluded.sales_tax_rate,customer_note=excluded.customer_note,updated_at=now()")
                .bind(job).bind(mechanic.shop_id).bind(number).bind(items).bind(subtotal as i32).bind(tax as i32).bind(total).bind(rate>0.0).bind(rate/100.0).bind(input.note).execute(&mut *tx).await.map_err(db_error)?;
            if input.action == "finalize" {
                sqlx::query(
                    "UPDATE invoices SET status='FINALIZED',finalized_at=now() WHERE job_id=$1",
                )
                .bind(job)
                .execute(&mut *tx)
                .await
                .map_err(db_error)?;
            }
        }
        "paid" if current["status"] == "FINALIZED" && current["payment"] == "UNPAID" => {
            let method = input.method.as_deref().unwrap_or("");
            if !matches!(
                method,
                "CASH" | "CARD" | "CHECK" | "ZELLE" | "VENMO" | "CASH_APP" | "OTHER"
            ) {
                return Err(ApiError::bad("Choose a payment method."));
            }
            sqlx::query("UPDATE invoices SET payment_status='PAID',payment_method=$2::payment_method,paid_at=now() WHERE job_id=$1").bind(job).bind(method).execute(&mut *tx).await.map_err(db_error)?;
        }
        "close" if status == "OPEN" && current["status"] == "FINALIZED" => {
            sqlx::query(
                "UPDATE jobs SET status='COMPLETED',closed_at=now(),updated_at=now() WHERE id=$1",
            )
            .bind(job)
            .execute(&mut *tx)
            .await
            .map_err(db_error)?;
            sqlx::query("UPDATE job_access_tokens SET expires_at=now()+interval '48 hours' WHERE job_id=$1 AND revoked_at IS NULL").bind(job).execute(&mut *tx).await.map_err(db_error)?;
        }
        _ => return Err(ApiError::bad("This invoice action is unavailable.")),
    }
    let result = invoice(&mut tx, job, false).await?;
    tx.commit().await.map_err(db_error)?;
    Ok(Json(result))
}
type Tx<'a> = Transaction<'a, Postgres>;
async fn owned(tx: &mut Tx<'_>, id: Uuid, mechanic: &Mechanic) -> ApiResult<String> {
    sqlx::query_scalar("SELECT status::text FROM jobs WHERE id=$1 AND shop_id=$2 AND archived_at IS NULL FOR UPDATE")
        .bind(id).bind(mechanic.shop_id).fetch_optional(&mut **tx).await.map_err(db_error)?.ok_or_else(missing)
}
async fn issue(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<Value>> {
    let mechanic = actor(&headers, &state).await?;
    let mut tx = state.db.begin().await.map_err(db_error)?;
    let status = owned(&mut tx, id, &mechanic).await?;
    let token = Uuid::new_v4().to_string();
    sqlx::query(
        "UPDATE job_access_tokens SET revoked_at=now() WHERE job_id=$1 AND revoked_at IS NULL",
    )
    .bind(id)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    sqlx::query("INSERT INTO job_access_tokens(job_id,token_digest,expires_at) VALUES($1,$2,CASE WHEN $3='OPEN' THEN 'infinity'::timestamptz ELSE now()+interval '48 hours' END)")
        .bind(id).bind(digest(&token)).bind(status).execute(&mut *tx).await.map_err(db_error)?;
    tx.commit().await.map_err(db_error)?;
    Ok(Json(json!({"token":token})))
}
async fn access(tx: &mut Tx<'_>, headers: &HeaderMap) -> ApiResult<(Uuid, Uuid, String)> {
    let token = headers
        .get("x-job-access")
        .and_then(|v| v.to_str().ok())
        .ok_or_else(missing)?;
    sqlx::query_as("SELECT j.id,j.customer_id,j.status::text FROM jobs j JOIN job_access_tokens t ON t.job_id=j.id WHERE token_digest=$1 AND revoked_at IS NULL AND expires_at>now() AND (j.archived_at IS NULL OR j.status='COMPLETED') FOR UPDATE OF j,t")
        .bind(digest(token)).fetch_optional(&mut **tx).await.map_err(db_error)?.ok_or_else(missing)
}
async fn messages(tx: &mut Tx<'_>, id: Uuid) -> ApiResult<Value> {
    sqlx::query_scalar("SELECT COALESCE(jsonb_agg(jsonb_build_object('id',id,'sender',sender,'body',body,'at',created_at) ORDER BY created_at,id),'[]') FROM job_messages WHERE job_id=$1")
        .bind(id).fetch_one(&mut **tx).await.map_err(db_error)
}
async fn view(State(state): State<AppState>, headers: HeaderMap) -> ApiResult<Json<Value>> {
    let mut tx = state.db.begin().await.map_err(db_error)?;
    let (id, _, status) = access(&mut tx, &headers).await?;
    let mut job: Value = sqlx::query_scalar("SELECT jsonb_build_object('number',j.number,'shop',sh.name,'vehicle',concat_ws(' ',v.year,v.make,v.model)) FROM jobs j JOIN shops sh ON sh.id=j.shop_id JOIN vehicles v ON v.id=j.vehicle_id WHERE j.id=$1")
        .bind(id).fetch_one(&mut *tx).await.map_err(db_error)?;
    job["status"] = json!(status);
    job["updates"] = updates(&mut tx, id).await?;
    job["services"] = json!(sqlx::query_scalar::<_,Value>("SELECT jsonb_build_object('id',s.id,'title',s.title,'status',s.status,'proposal',p.id,'decision',p.status,'cents',p.subtotal_cents,'statement',p.authorization_statement,'items',(SELECT jsonb_agg(jsonb_build_object('description',description,'cents',total_cents) ORDER BY position) FROM proposal_items WHERE proposal_id=p.id)) FROM services s LEFT JOIN LATERAL (SELECT * FROM proposals WHERE service_id=s.id ORDER BY version DESC LIMIT 1) p ON true WHERE s.job_id=$1 ORDER BY s.created_at")
        .bind(id).fetch_all(&mut *tx).await.map_err(db_error)?);
    job["messages"] = messages(&mut tx, id).await?;
    job["invoice"] = invoice(&mut tx, id, true).await?;
    tx.commit().await.map_err(db_error)?;
    Ok(Json(job))
}
#[derive(Deserialize)]
struct Decision {
    decision: String,
}
async fn decide(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(proposal): Path<Uuid>,
    Json(input): Json<Decision>,
) -> ApiResult<Json<Value>> {
    if !matches!(input.decision.as_str(), "APPROVED" | "DECLINED") {
        return Err(ApiError::bad("Invalid decision."));
    }
    let mut tx = state.db.begin().await.map_err(db_error)?;
    let (job, customer, status) = access(&mut tx, &headers).await?;
    if status != "OPEN" {
        return Err(ApiError::bad("Job is closed."));
    }
    let (service,statement): (Uuid,String)=sqlx::query_as("UPDATE proposals p SET status=$3::proposal_status FROM services s WHERE p.id=$1 AND p.service_id=s.id AND s.job_id=$2 AND p.status='PENDING' AND p.customer_approval_required RETURNING s.id,p.authorization_statement")
        .bind(proposal).bind(job).bind(&input.decision).fetch_optional(&mut *tx).await.map_err(db_error)?.ok_or_else(||ApiError(StatusCode::CONFLICT,"Proposal is no longer pending.".into()))?;
    sqlx::query("INSERT INTO proposal_decisions(proposal_id,decision,actor,source,customer_id,authorization_statement) VALUES($1,$2::decision_kind,'CUSTOMER','PORTAL',$3,$4)")
        .bind(proposal).bind(&input.decision).bind(customer).bind(statement).execute(&mut *tx).await.map_err(db_error)?;
    sqlx::query("UPDATE services SET status=$2::service_status WHERE id=$1")
        .bind(service)
        .bind(if input.decision == "APPROVED" {
            "APPROVED"
        } else {
            "OPEN"
        })
        .execute(&mut *tx)
        .await
        .map_err(db_error)?;
    notify_mechanics(&mut tx, job, "Customer proposal decision").await?;
    sqlx::query("UPDATE jobs SET updated_at=now() WHERE id=$1")
        .bind(job)
        .execute(&mut *tx)
        .await
        .map_err(db_error)?;
    tx.commit().await.map_err(db_error)?;
    Ok(Json(json!({"saved":true})))
}
#[derive(Deserialize)]
struct Message {
    body: String,
}
async fn send(
    tx: &mut Tx<'_>,
    job: Uuid,
    status: &str,
    body: &str,
    customer: Option<Uuid>,
    mechanic: Option<Uuid>,
) -> ApiResult<()> {
    if status != "OPEN" {
        return Err(ApiError::bad("Job is closed."));
    }
    require(body, "Message")?;
    if body.len() > 8000 {
        return Err(ApiError::bad("Message is too long."));
    }
    sqlx::query("INSERT INTO job_messages(job_id,sender,customer_id,mechanic_id,body) VALUES($1,CASE WHEN $3::uuid IS NULL THEN 'MECHANIC'::message_sender ELSE 'CUSTOMER' END,$3,$4,$2)")
        .bind(job).bind(body.trim()).bind(customer).bind(mechanic).execute(&mut **tx).await.map_err(db_error)?;
    Ok(())
}
async fn customer_send(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<Message>,
) -> ApiResult<Json<Value>> {
    let mut tx = state.db.begin().await.map_err(db_error)?;
    let (job, customer, status) = access(&mut tx, &headers).await?;
    send(&mut tx, job, &status, &input.body, Some(customer), None).await?;
    notify_mechanics(&mut tx, job, "New customer message").await?;
    tx.commit().await.map_err(db_error)?;
    Ok(Json(json!({"saved":true})))
}
async fn mechanic_messages(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(job): Path<Uuid>,
) -> ApiResult<Json<Value>> {
    let mechanic = actor(&headers, &state).await?;
    let mut tx = state.db.begin().await.map_err(db_error)?;
    owned(&mut tx, job, &mechanic).await?;
    let result = messages(&mut tx, job).await?;
    sqlx::query("UPDATE job_messages SET read_by_mechanic_at=now() WHERE job_id=$1 AND sender='CUSTOMER' AND read_by_mechanic_at IS NULL").bind(job).execute(&mut *tx).await.map_err(db_error)?;
    tx.commit().await.map_err(db_error)?;
    Ok(Json(result))
}
async fn mechanic_send(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(job): Path<Uuid>,
    Json(input): Json<Message>,
) -> ApiResult<Json<Value>> {
    let mechanic = actor(&headers, &state).await?;
    let mut tx = state.db.begin().await.map_err(db_error)?;
    let status = owned(&mut tx, job, &mechanic).await?;
    send(&mut tx, job, &status, &input.body, None, Some(mechanic.id)).await?;
    tx.commit().await.map_err(db_error)?;
    Ok(Json(json!({"saved":true})))
}
