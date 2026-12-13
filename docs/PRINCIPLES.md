# The Learner's Permit: what this demo shows

This file states The Learner's Permit as this demo shows it. The demo is a lab: ideas are built and tested here first, as long as they follow the Two-Axis Trust Model. Scott Reasinger keeps the definition of record outside this repository and decides which lessons from the lab go into it. What this file says The Learner's Permit is follows that definition; what it says about the demo can change with the demo (`docs/decisions.md` D-010).

## The idea

An AI system earns supervised authority the way a new driver does: it explains every decision, builds a track record including the misses, gets more autonomy only where it has proven consistent, and keeps hard boundaries where it hasn't. The human is the instructor who sets pass/fail criteria and can revoke.

"Show Your Work" is the supporting line. The work has to be real before the reasoning matters: confirmed action first, explanation second.

## The Two-Axis Trust Model

Trust is measured on two axes that are never averaged together.

- **Judgment Accuracy:** was the call right? Graded, gradual and tolerant of misses. It drives a category's progress through the stages.
- **Verified Execution:** did the claimed action actually happen, confirmed against real system state? Binary.

## The Confirmation Floor

One false report of a completed action is an instant, permanent revoke in that category, whatever the accuracy score. A fabricated action report is never averaged into an accuracy score. In this demo a revoked category stays revoked.

## How the demo shows it

- **Permits are per category.** Each category of decision earns its own permit from its own record. The demo has five: Emergency Dispatch, Vendor Invoice, Refund / Credit, Escalation and Software Delivery.
- **Three stages.** At **Learner**, a person requests each recommendation and sets both Judgment and Verified Execution. At **Supervised**, the recommendation and its Judgment grade run automatically and a person still confirms execution. At **Licensed**, execution is checked automatically against the system of record. The thresholds are set by the instructor, not the agent, and are shown in the app.
- **Two planted failures.** Two scenarios, one in Vendor Invoice and one in Software Delivery, are built to fail Verified Execution at Licensed, with nobody watching, so the revoke can be seen.
- **Every decision carries its reasoning,** and every review is on the audit trail.

## What this repo is, and is not

- **Is:** a public demo with an invented company and invented data.
- **Is not:** a service. Nothing outside this repo reads from it or writes to it (`docs/decisions.md` D-011).

## North star

Show in public, with invented data, that The Learner's Permit is a general way to hand authority to an AI agent: one that holds in more than one kind of work.
