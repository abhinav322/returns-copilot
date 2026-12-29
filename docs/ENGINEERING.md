# Engineering notes

[Back to the README](../README.md)

How the system works in detail, how it was evaluated, and what testing uncovered.

## What the system does

The assistant currently supports three request types.

### Return requests

For return-related questions, the system:

1. Retrieves order information from MySQL.
2. Applies deterministic return eligibility rules.
3. Retrieves relevant policy evidence from PostgreSQL with pgvector.
4. Generates a grounded customer-facing explanation using a local LLM.
5. Validates the generated answer against structured order facts.
6. Routes low-confidence or problematic responses to human review.
7. Persists interrupted workflows using PostgreSQL-backed LangGraph checkpoints.

### Shipment tracking

For "Where is my order?" requests, the system:

1. Routes the request to the shipment workflow.
2. Calls a mock courier REST API.
3. Handles transient failures with retry logic.
4. Produces a customer-facing shipment update.

If the courier service is unavailable, the application returns a controlled deterministic fallback rather than failing the entire request.

### Unsupported requests

Questions outside the supported return and shipment domains are routed to a deterministic fallback response rather than being passed freely to the LLM.

## Design principles

### Deterministic decisions before generation

The LLM does not decide whether an order is eligible for return.

Return eligibility is calculated using application business logic based on structured fields such as delivery date, item condition, and final-sale status.

The LLM receives the resulting decision and explains it to the customer.

```text
Business decision
        ↓
Deterministic application logic

Customer explanation
        ↓
LLM + retrieved evidence
```

### RAG as supporting evidence

Policy retrieval supports and cites the explanation.

Retrieved policy text does not establish order-specific facts.

Structured order data remains the source of truth for facts such as:

```text
final-sale status
item condition
delivery date
return eligibility result
```

This prevents a retrieved policy section from being treated as evidence that a specific order has that property.

### Human-in-the-loop review

Responses can be paused when retrieval confidence is below the configured human-review threshold or answer validation detects a problem.

A reviewer can approve the generated draft, edit and approve it, or reject the response.

LangGraph checkpointing allows the workflow to pause and later resume using the same thread ID.

### Graceful degradation

External service failure does not automatically crash the user workflow.

For example, if the courier API is unavailable, the shipment workflow returns a controlled fallback response.

## Human review workflow

A return response may enter:

```text
pending_review
```

The frontend exposes the generated draft, deterministic return decision, validation issues, retrieved policy sources, and workflow thread ID.

A reviewer can modify the answer before approval.

The workflow then resumes from the PostgreSQL checkpoint instead of restarting from the beginning.

## Relevance and human-review thresholds

The application separates two different confidence concepts:

```text
RAG_RELEVANCE_THRESHOLD=0.50
HUMAN_REVIEW_THRESHOLD=0.70
```

The relevance threshold determines whether retrieved evidence is sufficiently relevant to use.

The human-review threshold determines whether the generated result should require reviewer approval.

These thresholds intentionally serve different purposes.

## MCP Integration — Local Qwen AI Agent

Returns Copilot also provides a Model Context Protocol (MCP)
server, allowing AI clients to discover and execute backend tools.

### Available MCP tools

1. `check_return_eligibility`
   - Retrieves order information from MySQL.
   - Applies deterministic return eligibility rules.
   - Returns the decision, reason and allowed return window.

2. `track_shipment`
   - Calls the mock courier REST API.
   - Retrieves tracking status and shipment information.
   - Handles missing shipments and service failures.

3. `search_policy`
   - Searches policy documents stored in PostgreSQL + pgvector.
   - Uses semantic search and BM25 with Reciprocal Rank Fusion.
   - Returns three relevant policy passages with source metadata.

### Architecture

User question
    ↓
Ollama — Qwen3 4B Instruct
    ↓
Python MCP client
    ↓
MCP server
    ↓
MySQL / Courier API / PostgreSQL + pgvector
    ↓
Tool results returned to Qwen
    ↓
Grounded natural-language response

### Running the MCP client

Complete the main project's database setup first.

Install the additional MCP dependency:

```powershell
python -m pip install "mcp==2.3.0"
```

Ensure Docker services and Ollama are running.

Start the mock courier API in a separate terminal:

```powershell
python -m uvicorn backend.courier_app:app --port 8001
```

Start the interactive MCP client from the repository root:

```powershell
python ollama_mcp_client.py
```

The MCP client automatically starts the MCP server using stdio.

Example questions:

- Can I return order ORD-1001?
- Where is my shipment for order ORD-2001?
- What is the standard return window in the UK?

Type `exit` to end the session.

### Reliability improvements

During testing, semantic retrieval ranked the correct UK return
window passage fourth, causing an incomplete AI response.

The MCP policy tool was updated to use the existing hybrid
retrieval implementation, moving the relevant passage into the
top three results for the tested query.

A regression test was added to verify retrieval of the 30-day
UK return policy.

The MCP integration uses local Ollama inference and does not
require a paid LLM API.

### Testing

Run the full backend test suite:

```powershell
python -m pytest -q
```

Previous verified CI result: 26 backend tests passed.

The MCP integration is a local demonstration and does not
include production customer authentication or authorization.

## Evaluation

The project includes dedicated evaluation scripts rather than relying only on manual testing.

![Evaluation dashboard with documented curated test results](images/copilot-evaluation-demo.png)

The evaluation screen presents the documented results below, not live performance monitoring or production accuracy.

### Intent classification

Curated evaluation set:

```text
21 / 21 cases passed
```

The set contains return, shipment/WISMO, and unsupported requests.

This is an evaluation result on the included curated dataset and should not be interpreted as general production accuracy.

### Semantic retrieval

Current semantic retrieval evaluation:

```text
Top-1 accuracy: 90.91%
Hit@3:           100.00%
MRR:             0.9545
```

### RAG answer evaluation

Current answer evaluation:

```text
7 / 7 cases passed
Grounded answers: 4 / 4
Abstentions:      3 / 3
```

The answer evaluator is heuristic and does not represent full semantic entailment evaluation.

### Retrieval experiments

The repository also contains experiments with:

```text
BM25 + semantic hybrid retrieval
Reciprocal Rank Fusion
cross-encoder reranking
relevance-threshold calibration
```

The two search methods are used in different places:

- **Main return workflow:** semantic search with pgvector. It was simpler and performed well on the evaluation set.
- **MCP `search_policy` tool:** hybrid search (BM25 and semantic, combined with Reciprocal Rank Fusion). It fixed a query where semantic search alone ranked the right passage fourth.

## Reliability and safety controls

The application includes safeguards for deterministic return eligibility, retrieval relevance filtering, citation validation, order-fact consistency, human review, persistent workflow checkpoints, courier retries, service-failure fallbacks, unsupported intents, sanitized API errors, request tracing, and structured logging.

The answer validator is deliberately lightweight and rule-based.

It is not presented as a complete semantic hallucination detector.

## Continuous integration

GitHub Actions runs automatically on pushes and pull requests targeting `main`.

The frontend CI job performs:

```text
npm ci
npm run lint
npm test
npm run build
npm run build:demo
```

The frontend unit tests exercise the synthetic scenario and review logic, and CI uploads the static demo build.

The backend CI job creates clean MySQL and PostgreSQL + pgvector service containers, installs the Python dependencies, creates and seeds the application database, prepares LangGraph checkpoints, and runs the pytest suite.

This validates the project in a clean Linux environment rather than relying only on the local development machine.

## Observability

Each HTTP request receives a request ID.

The backend emits structured JSON logs containing fields such as:

```text
request_id
method
path
status_code
duration_ms
order_number
thread_id
intent
workflow_status
```

The workflow thread ID and HTTP request ID are intentionally separate.

`request_id` traces an individual HTTP request.

`thread_id` identifies a persistent LangGraph workflow across multiple HTTP requests.

This allows a human-review resume request to receive a new HTTP request ID while continuing the same workflow thread.

## Lessons from end-to-end testing

### Retrieved policy text can become a false order fact

During testing, a retrieved `Final Sale Items` policy section caused the LLM to transform a general policy statement into an incorrect order-specific claim.

The order itself was not final sale.

Human review prevented the draft from being automatically released.

The workflow was strengthened with two layers of protection:

```text
Prompt constraints
+
deterministic order-fact validation
```

This demonstrates why successful retrieval alone does not guarantee grounded generation.

### Safety validators can also create false positives

Later end-to-end testing revealed another failure mode in the validation layer itself.

A generated sentence contained:

```text
whether it is marked as final sale
```

The initial regex validator incorrectly interpreted the substring:

```text
it is marked as final sale
```

as a factual assertion.

That produced a false-positive validation warning.

A regression test was written before changing the production code. The validator was then updated to distinguish asserted statements from conditional phrases introduced by terms such as `whether` and `if`.

The regression cycle was:

```text
UI failure discovered
        ↓
Regression test written
        ↓
Test failed
        ↓
Validator fixed
        ↓
Regression test passed
        ↓
Full 25-test suite at that time passed
```

This reinforced an important design lesson: safety layers themselves need testing, observability, and evaluation.

## Technology stack

### Backend

```text
Python
FastAPI
LangGraph
SQLAlchemy
MySQL
PostgreSQL
pgvector
psycopg
PyMySQL
HTTPX
pytest
```

### AI and retrieval

```text
Ollama
Qwen3 4B Instruct
Sentence Transformers
all-MiniLM-L6-v2
semantic vector retrieval
BM25 experimentation
cross-encoder reranking experimentation
```

### Frontend

```text
React
Vite
JavaScript
CSS
```

### Infrastructure

```text
Docker Compose
MySQL 8.4
PostgreSQL 16 + pgvector
GitHub Actions
```

## Repository structure

```text
returns-copilot/
├── .github/
│   └── workflows/
│       ├── ci.yml
│       └── pages.yml
├── backend/
│   ├── rag/
│   │   ├── chunking.py
│   │   ├── create_vector_tables.py
│   │   ├── embeddings.py
│   │   ├── hybrid_search.py
│   │   ├── ingest_to_pgvector.py
│   │   ├── ingestion.py
│   │   ├── ollama_client.py
│   │   ├── pgvector_search.py
│   │   ├── rag_pipeline.py
│   │   ├── reranker.py
│   │   ├── semantic_search.py
│   │   ├── vector_database.py
│   │   └── vector_models.py
│   ├── workflow/
│   │   ├── checkpoint_database.py
│   │   ├── order_return_graph.py
│   │   ├── setup_checkpoints.py
│   │   ├── shipment_status_graph.py
│   │   └── support_router_graph.py
│   ├── app.py
│   ├── config.py
│   ├── courier_app.py
│   ├── courier_client.py
│   ├── create_tables.py
│   ├── database.py
│   ├── db_models.py
│   ├── intent_classifier.py
│   ├── logging_config.py
│   ├── models.py
│   ├── order_assistant.py
│   ├── repositories.py
│   ├── returns_logic.py
│   ├── seed_data.py
│   ├── services.py
│   └── startup.py
├── data/
│   └── policies/
│       ├── eu_returns.md
│       ├── product_care.md
│       └── uk_returns.md
├── docs/
│   ├── images/
│   ├── ENGINEERING.md
│   └── SETUP.md
├── eval/
│   ├── intent_cases.json
│   ├── rag_answer_cases.json
│   ├── rag_negative_cases.json
│   ├── rag_retrieval_cases.json
│   ├── run_hybrid_retrieval_eval.py
│   ├── run_intent_eval.py
│   ├── run_rag_answer_eval.py
│   ├── run_rag_retrieval_eval.py
│   ├── run_reranker_eval.py
│   └── run_threshold_eval.py
├── frontend/
│   ├── public/
│   │   ├── favicon.svg
│   │   └── preview.png
│   ├── src/
│   │   ├── App.css
│   │   ├── App.jsx
│   │   ├── demo.js
│   │   ├── index.css
│   │   └── main.jsx
│   ├── tests/
│   │   └── demo.test.js
│   ├── .env.example
│   ├── eslint.config.js
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── tests/
│   ├── test_answer_validation.py
│   ├── test_courier_app.py
│   ├── test_courier_client.py
│   ├── test_mcp_policy_retrieval.py
│   ├── test_returns_api.py
│   ├── test_seed_data.py
│   ├── test_support_api.py
│   └── test_support_router.py
├── .env.example
├── docker-compose.yml
├── mcp_server.py
├── ollama_mcp_client.py
├── pytest.ini
├── README.md
├── requirements.txt
└── test_mcp_client.py
```

## Future improvements

Potential extensions include:

```text
authentication and customer/order authorization
semantic or NLI-based answer verification
production-grade model serving
distributed tracing
outbound request-ID propagation
larger retrieval and generation evaluation datasets
containerized backend and frontend services
cloud deployment
deployment automation
```

## Original interface screenshots

The following screenshots document the original interface and real local backend workflow.

### Return workflow with human review

The return workflow evaluates structured order data first, retrieves supporting policy evidence, generates a draft response, validates that response against known order facts, and pauses for human review when confidence or validation checks require it.

![Return workflow result](images/return-result.png)

The reviewer can reject the response, approve it unchanged, or edit it before approval.

![Human review controls](images/return-review.png)

The UI also exposes the deterministic decision, validation issues, retrieval confidence, and supporting policy sources.

![Return validation and policy sources](images/return-validation.png)

### Shipment tracking workflow

Shipment questions are routed separately to the WISMO workflow.

The assistant calls the courier service and returns a customer-facing update.

![Shipment assistant response](images/shipment-result.png)

Structured shipment information remains visible alongside the generated response.

![Shipment tracking details](images/shipment-details.png)
