use std::{
    io::Write,
    process::{Command, Stdio},
};

// Keys are server-generated UUIDs. The prefix persists which backend owns each object.
pub async fn transfer(key: String, upload: Option<Vec<u8>>) -> anyhow::Result<Vec<u8>> {
    tokio::task::spawn_blocking(move || {
        let bucket = std::env::var("S3_BUCKET")?;
        let uri = format!("s3://{bucket}/{key}");
        let mut command = Command::new("aws");
        if let Ok(endpoint) = std::env::var("S3_ENDPOINT") {
            command.args(["--endpoint-url", &endpoint]);
        }
        for (source, target) in [
            ("S3_REGION", "AWS_DEFAULT_REGION"),
            ("S3_ACCESS_KEY_ID", "AWS_ACCESS_KEY_ID"),
            ("S3_SECRET_ACCESS_KEY", "AWS_SECRET_ACCESS_KEY"),
        ] {
            if let Ok(v) = std::env::var(source) {
                command.env(target, v);
            }
        }
        command.args(["s3", "cp", "--only-show-errors"]);
        if upload.is_some() {
            command.args(["-", &uri]);
        } else {
            command.args([&uri, "-"]);
        }
        let mut child = command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()?;
        if let Some(bytes) = upload {
            child.stdin.take().unwrap().write_all(&bytes)?;
        }
        let result = child.wait_with_output()?;
        anyhow::ensure!(result.status.success(), "Object storage transfer failed");
        Ok(result.stdout)
    })
    .await?
}
