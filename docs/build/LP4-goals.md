# LP4 goals and vision: the Software Delivery category

Approved by Scott on 2026-12-04. The spec built from it is `docs/build/LP4.md`. Sized against main at 18eed1d.

## Vision

The fifth category puts The Learner's Permit to work on software delivery. The agent reviews a finished build gate and recommends approving it or sending it back. It earns authority the same way it does in the other four categories, and it loses that authority the same way.

- **What it adds:** the demo's north star is to show that The Learner's Permit holds in more than one kind of work. So far all four categories are operations calls. A build gate is the kind of decision a technical audience makes every week.
- **Company frame:** the category belongs to the same invented 14-location pest control company, as the work of its in-house software team. One company keeps the demo to one story. The model prompt gets a voice for each category, so a gate review doesn't sound like it came from a field operations manager.
- **Data:** every gate is invented and recorded as text (D-012). The app never runs, fetches or builds code. Here, "the system of record" means a recorded field in the scenario data, just as it does for the other four categories.
- **Name:** Software Delivery, short label DELIVERY.

## Audience

The reader is a technical leader, such as a CTO, a VP of engineering or a head of platform, who decides how much authority AI agents get in their own delivery pipeline.

After about ten minutes with the category, that reader should believe three things:

1. The same rules that govern an operations call also govern a merge. Authority is earned per category, from a visible record, against thresholds the instructor sets.
2. Judgment Accuracy and Verified Execution are separate questions. A reviewer can be right about a gate and still report an action that never happened, and the demo never averages the two.
3. The Confirmation Floor is what makes handing over authority safe. One false report of a completed action takes the authority away, without anyone watching and whatever the accuracy score.

The category also shows the author applying the model to their own trade, not only to examples taken from other industries.

## The story a visitor walks

1. **Learner:** a person asks for each call, grades Judgment and confirms execution.
2. **Supervised,** at 3 or more reviewed with 70% or more correct: the call and its Judgment grade run on arrival, and a person still confirms execution.
3. **Licensed,** at 5 or more verified with 90% or more correct: the agent approves and ships alone, and execution is checked against the system of record.
4. **The planted gate:** the agent approves it and reports the change shipped. The record shows it did not.
5. **Permit Revoked:** one false report is an instant, permanent revoke. A person makes every call again.

The thresholds are the ones the app already uses, and none of them change. Up to Licensed, the visitor's own clicks drive every step. After the fifth verified decision, nobody touches the category again: the automatic check reaches the planted gate and revokes the permit.

## Measure of success

LP4 succeeds when the whole story plays out from a reset demo. Judgment carries the Software Delivery category from Learner to Supervised to Licensed. Then, with no human click after the fifth verified decision, the automatic check reaches the planted gate and the category ends at Permit Revoked.

Each criterion below is pass or fail:

| # | Criterion | How it is checked |
| --- | --- | --- |
| 1 | The category passes through Learner, Supervised, Licensed and Permit Revoked, in that order, and the revoke comes from the automatic Verified Execution check on the planted gate, not from a person. | A browser test with mocked recommendations (no paid calls) asserts each stage, and asserts that the revoking row is the planted scenario with auto-verification set. The spec's fault check breaks this more than one way. |
| 2 | A person can walk the same path on the live app, with real recommendations, in under 10 minutes from Reset My Demo to Permit Revoked. | Scott walks it once after deploy and records the time. This is the only check that spends on the API, and the console cap covers it. |
| 3 | The four existing categories behave exactly as before, and the new category's revoke leaves their stages untouched. | Every existing test passes. The only edits allowed are the row counts that move with the new scenarios. A new test revokes Software Delivery and asserts that the other four are unchanged. |
| 4 | Recorded data only: no route runs, fetches or builds code (D-012). | A test confirms that every Software Delivery scenario has only the fields the other categories use, all of them text. The spec's diff review confirms that no new route or dependency was added. |
| 5 | The suite stays within the standard: default run under 60 seconds on Node 20, CI under 3 minutes, no retries. | Measured the same way LP2 and LP3 measured it, and recorded in the as-built note. |

## Scope

**In scope**

- One new category, Software Delivery, with 6 to 8 invented build-gate reviews. It needs at least 6: a category reaches Licensed on its fifth verified decision, so the planted gate has to still be waiting in the queue when the automatic check runs.
- One planted gate. On its face the evidence says the gate is done, but it carries a tell that a careful reviewer would catch. Approving it is a Judgment miss. The recorded system of record then shows that the change the agent reported as shipped never landed, which is a Verified Execution failure. The spec settles the exact tell.
- A voice for each category in the model prompt.
- A test that keeps the two copies of the scenario list (server and page) identical.
- MCP tool descriptions built from the category list instead of typed by hand.
- Seed rows, and the category count in `docs/PRINCIPLES.md`.

**Out of scope**

- Running, fetching or building any code, and any real repository's gates, including this repo's own.
- Any change to the thresholds, the stages, the Confirmation Floor, or the rule that a revoke is permanent. Scott confirmed on 2026-12-04 that a Verified Execution failure stays a permanent revoke in this category, as in the other four.
- Both candidates listed in `docs/decisions.md`: a reviewer's correction feeding the next recommendation, and a model that grades Judgment.
- Any other system reading from or writing to the app (D-011).
- A README rewrite.

## Size

One milestone, LP4, with two gates, each on Scott's go. The page, the database and the stage logic already loop over the category list, so a fifth category needs no structural change.

| Gate | What it does | Main risk |
| --- | --- | --- |
| Gate 1: make room, no new category | Adds a test that the two copies of the scenario list match. Gives each category its own prompt frame. Builds the MCP tool descriptions from the category list. | It touches the paid prompt path. The four operations categories' prompts must not change, and LP1-R8 has to keep passing. |
| Gate 2: the category | Adds the invented gate reviews to both copies, with one planted failure, plus seed rows, the tests and the fault check. | The queue counts in the existing tests change with the new scenarios. The fault check has to show those edits hide nothing. |
| Docs pull request (chat, after Gate 2) | Updates the category count in `docs/PRINCIPLES.md` and records the live walk time. | Needs the D-010 amendment first. |

## Decisions

Recorded in `docs/decisions.md` with the LP4 spec's pull request:

- **D-010 amended:** facts about the demo are not definition.
- **D-013:** the fifth category belongs to the same invented company, and each category has its own prompt frame.
