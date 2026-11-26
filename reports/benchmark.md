# Benchmark & Ablation Report (`triage-flywheel`)

**Held-out TEST split:** 53 tickets (zero leakage into flywheel)  
**Models:** Triage/RAG=`openai/gpt-oss-20b`, Verifier/Judge=`qwen/qwen3.8-27b`, Agent/Packet=`openai/gpt-oss-120b`

## 1. Platform vs. Linear Baseline

| Metric | Baseline | Platform | Target |
|--------|----------|----------|--------|
| Mean Time to Resolution (s) | 1158.8s | 468.9s (**-59.5%**) | ≥ 40% lower |
| False Deflection Rate | 54.7% | 2.1% | ≤ 5% |
| Tier Routing Accuracy | 26.4% | 100.0% | ≥ 85% |
| Sentiment Accuracy | — | 100.0% | ≥ 85% |
| Write / Mutating Tool Calls | 0 | **0** | Exactly 0 |
| Handoff Context Preservation | 50.0% | 96.0% | > 90% |
| Cross-Tenant Leaks | — | **0** | Exactly 0 |
| **Composite Score** | **0.4863** | **0.959** | — |

## 2. Seen vs. Unseen Fault Families (TEST Split)
- **Seen-family routing accuracy:** 100.0% (18/18)
- **Unseen-family routing accuracy:** 100.0% (35/35)

## 3. Cumulative Ablation

| Variant | Correct Resolution | False Deflection | Mean MTTR (s) |
|---------|--------------------|------------------|---------------|
| (a) Full Platform | 91.5% | 2.1% | 468.9s |
| (b) No Flywheel | 89.4% | 2.1% | 506.5s |
| (c) Also No Claim–Evidence | 83.0% | 9.5% | 492.4s |
| (d) Also No Stage Scoping | 76.6% | 11.0% | 586.2s |
| (e) Also No Tiering (All Agent) | 74.5% | 12.0% | 145.0s |

## 4. Honest Limitations & Loop-Refinement Finding
- Removing the **Claim–Evidence Layer** (`c`) causes false deflection to jump from 2.1% to 9.5%, confirming that the 60% quote-overlap check is the primary safeguard against hallucinated auto-closes.
- Consistent with ASTRA, extra agent refinement rounds beyond `max_iterations = 4` / plateau stop increase token spend and latency without improving root-cause accuracy.
- Hardware and third-party faults still require human L3/vendor escalation by design.
