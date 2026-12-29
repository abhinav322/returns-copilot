# Setup and running

[Back to the README](../README.md)

Everything needed to run the full local system. To try the project without installing anything, open the [live demo](https://abhinav322.github.io/returns-copilot/).

## Local setup

### Prerequisites

Install Python 3.12+, Docker Desktop, Ollama, Node.js, npm, and Git.

### 1. Clone the repository

```bash
git clone https://github.com/abhinav322/returns-copilot.git
cd returns-copilot
```

### 2. Create the Python environment

On Windows:

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
```

Install dependencies:

```powershell
python -m pip install -r requirements.txt
```

### 3. Configure environment variables

Copy:

```text
.env.example
```

to:

```text
.env
```

and replace the example development passwords with your local values.

For the frontend, copy:

```text
frontend/.env.example
```

to:

```text
frontend/.env
```

### 4. Start MySQL and PostgreSQL

```powershell
docker compose up -d
```

Verify:

```powershell
docker compose ps
```

### 5. Create and seed the application database

```powershell
python -m backend.create_tables
python -m backend.seed_data
```

You only need to do this once. Each time the app or the MCP server starts, it updates the sample orders' delivery dates so the examples keep working. For example, ORD-1001 is always 5 days old at startup. The mock courier's delivery dates also follow today's date. Set `REFRESH_SAMPLE_DATES=false` to turn this off.

### 6. Prepare the vector database

Create the pgvector-backed policy table:

```powershell
python -m backend.rag.create_vector_tables
```

Ingest the sample policy documents:

```powershell
python -m backend.rag.ingest_to_pgvector
```

### 7. Prepare LangGraph checkpoints

```powershell
python -m backend.workflow.setup_checkpoints
```

### 8. Install the local language model

The project currently uses:

```text
qwen3:4b-instruct
```

Pull it using Ollama:

```powershell
ollama pull qwen3:4b-instruct
```

Make sure Ollama is running before starting the backend.

## Running the application

The complete local application uses three processes.

### Main FastAPI application

From the repository root:

```powershell
python -m uvicorn backend.app:app --reload --port 8000
```

### Mock courier API

Open another terminal:

```powershell
python -m uvicorn backend.courier_app:app --reload --port 8001
```

### React frontend

Open another terminal:

```powershell
cd frontend
npm install
npm run dev
```

The frontend runs locally on port `5173`.

## Browser-only demo locally

No backend, Docker containers, model downloads or API keys are needed.

```bash
cd frontend
npm ci
npm run dev -- --mode demo
```

For a static build, run `npm run build:demo` followed by `npm run preview`.

## Example requests

### Return eligibility

```text
Order number: ORD-1001
Question: Can I return this item?
```

The workflow evaluates structured order data, retrieves relevant return-policy evidence, validates the generated explanation, and can request human review when confidence is low.

### Shipment tracking

```text
Order number: ORD-2001
Question: Where is my order?
```

The router sends the request to the shipment workflow, which calls the courier REST service.

### Unsupported request

```text
Order number: ORD-1001
Question: Do you offer gift cards?
```

The router classifies the request as unsupported and returns a controlled fallback.

## Testing

Run the backend suite from the repository root:

```powershell
python -m pytest -q
```

The latest count and status can be checked in [GitHub Actions](https://github.com/abhinav322/returns-copilot/actions).

The test suite covers return APIs, support routing, courier behavior, support API behavior, and answer-validation regression cases.
