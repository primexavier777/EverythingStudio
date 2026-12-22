FROM python:3.12-slim

WORKDIR /app
COPY . /app

ENV PYTHONUNBUFFERED=1
EXPOSE 4173 4174

CMD ["python", "-u", "server.py"]
