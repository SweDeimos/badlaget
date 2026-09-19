FROM python:3.12-slim

WORKDIR /app
COPY scraper/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY scraper/scrape.py scraper/server.py ./
COPY site /site

ENV SITE_DIR=/site
ENV DATA_DIR=/data
ENV PORT=8080
VOLUME ["/data"]
EXPOSE 8080

CMD ["python3", "server.py"]
