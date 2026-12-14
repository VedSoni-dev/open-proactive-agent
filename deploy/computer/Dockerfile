# The agent's cloud computer: a shell, Python, Node and a headless Chromium.
# Build:  docker build -t outpost-computer:latest deploy/computer
FROM mcr.microsoft.com/playwright/python:v1.49.0-noble

RUN apt-get update && apt-get install -y --no-install-recommends \
      git curl jq ripgrep unzip poppler-utils pandoc nodejs npm \
    && rm -rf /var/lib/apt/lists/*

RUN pip install --no-cache-dir --break-system-packages \
      requests beautifulsoup4 pandas matplotlib pypdf python-docx openpyxl

# Run as an unprivileged user; /workspace is a persistent volume per user.
RUN useradd -m -u 1500 agent && mkdir -p /workspace/.outpost/screens && chown -R agent:agent /workspace
COPY --chmod=755 browse.py ls.py /opt/outpost/
USER agent
WORKDIR /workspace
ENV HOME=/workspace PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

# Keep the container alive; the server runs commands with `docker exec`.
CMD ["sleep", "infinity"]
