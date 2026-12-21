FROM python:3.13-slim
RUN pip install --no-cache-dir sympy numpy pandas && useradd -u 10001 -M sandbox
COPY runner.py /srv/runner.py
USER sandbox
CMD ["python", "/srv/runner.py"]
