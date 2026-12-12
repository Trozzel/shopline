FROM python:3.12-slim
RUN pip install --no-cache-dir "psycopg[binary]>=3.2,<4"
COPY worker.py /app/worker.py
USER 10001
CMD ["python","/app/worker.py"]
