CREATE TABLE service_requests (
    service_id UUID NOT NULL REFERENCES services(id) ON DELETE CASCADE,
    job_request_id UUID NOT NULL REFERENCES job_requests(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (service_id, job_request_id)
);

CREATE INDEX service_requests_request_idx ON service_requests(job_request_id);
