# Returns Copilot

**Customer support where business rules decide, the AI explains, and a person checks anything risky.**

[![CI](https://github.com/abhinav322/returns-copilot/actions/workflows/ci.yml/badge.svg)](https://github.com/abhinav322/returns-copilot/actions/workflows/ci.yml)

### ▶ [Try the live demo](https://abhinav322.github.io/returns-copilot/)

It runs in your browser with nothing to install. Pick a customer question, watch it move through the workflow, then approve, edit or reject the reply yourself.

[![A support request moving through rules, policy evidence, a draft reply and human review](docs/images/demo.webp)](https://abhinav322.github.io/returns-copilot/)

<sub>The live demo replays five fixed synthetic scenarios. It does not call a live model or database. The full system in this repository runs locally.</sub>

## The idea

An AI model that decides refunds on its own can be confidently wrong. Here, the model never makes the decision:

1. **Rules decide.** Python code checks delivery date, item condition and final-sale status.
2. **Evidence supports.** The relevant policy text is retrieved and cited.
3. **The AI explains.** A local model turns the decision into a clear reply.
4. **Checks catch mistakes.** The draft is compared with the real order facts.
5. **A person steps in.** Low-confidence or conflicting replies pause until someone approves, edits or rejects them.

During testing, the model read a general "final sale" policy and drafted a reply treating an ordinary order as final sale. Human review stopped it from being released, and the fact check now looks for that kind of error. [Read what happened](docs/ENGINEERING.md#lessons-from-end-to-end-testing).

## Results

| Check | Result |
| --- | ---: |
| Customer questions sent to the right workflow | 21 of 21 |
| Correct policy passage ranked first | 90.9% |
| Correct policy passage in the top three | 100% |
| AI answer checks passed | 7 of 7 |

These come from the small curated test sets in [`eval/`](eval/), so they are not a measure of production accuracy.

## Architecture

```mermaid
flowchart TD
    U[Customer / React UI] --> API[FastAPI Support API]

    API --> R[Intent Router]

    R -->|RETURN| RG[Return LangGraph]
    R -->|WISMO| SG[Shipment LangGraph]
    R -->|UNKNOWN| F[Deterministic Fallback]

    RG --> DB[(MySQL Orders)]
    DB --> RULES[Deterministic Return Rules]

    RULES --> RETRIEVE[Policy Retrieval]
    RETRIEVE --> PG[(PostgreSQL + pgvector)]

    PG --> LLM[Local Ollama LLM]
    LLM --> VALIDATE[Answer Validation]

    VALIDATE -->|Safe| RESPONSE[Final Response]
    VALIDATE -->|Needs Review| HITL[Human Review]

    HITL --> CHECKPOINT[(PostgreSQL Checkpoints)]
    CHECKPOINT --> RESPONSE

    SG --> COURIER[Courier REST API]
    COURIER --> SHIPANSWER[Shipment Response]

    RESPONSE --> U
    SHIPANSWER --> U
    F --> U
```

## Built with

| Area | Tools |
| --- | --- |
| AI workflow | LangGraph, Ollama (Qwen3 4B), Sentence Transformers, MCP |
| Backend | Python, FastAPI, SQLAlchemy |
| Data | MySQL, PostgreSQL with pgvector |
| Frontend | React, Vite |
| Quality | pytest, ESLint, Docker Compose, GitHub Actions |

## Explore further

- **[Setup and running](docs/SETUP.md):** run the full system on your own machine
- **[Engineering notes](docs/ENGINEERING.md):** design decisions, evaluation, MCP tools, logging and lessons learned

## Current limitations

This is a local demonstration system rather than a production commerce platform.

Current limitations include synthetic order data, a mock courier service, no customer authentication or authorization, no customer ownership validation for order numbers, heuristic answer validation rather than semantic entailment, small curated evaluation datasets, and local Ollama inference rather than a horizontally scaled model service.

These limitations are documented intentionally rather than hidden.

## Author

**Abhinav Mondal**, MSc Business Analytics and Decision Sciences, University of Leeds

[GitHub profile](https://github.com/abhinav322) · [LinkedIn](https://www.linkedin.com/in/mondalabhinav)
