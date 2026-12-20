# Final reflection

GoodCode · GoodAbode · 16 December 2026

## What we built

Our first version had two forms. We entered a budget and one home, and the page told us how much money was left. Restarting the backend cleared both values. By the final demo, a student could sign in, compare homes around Tampere, save a shortlist and contact a landlord. We also added an assistant and a community where people could ask questions and share experiences.

The part we would show first is still the monthly total. A student can check the numbers without trusting a recommendation. That matters when a listing looks cheap until the extra costs are included.

## What went well

One of the most useful ideas came from a peer tester. After saving €800, they wanted to know how many homes they could afford before opening Explore. We already had the totals, so the change was small. The interesting part was deciding what to show when loading the homes failed. Saying “0 homes fit” would have given the student a reason to give up. We kept the budget visible and offered a retry.

Keeping the budget and search filter separate also paid off. Someone can try a lower price for one search without having to restore their normal budget afterwards.

## What was challenging

The frontend and backend changed at different times. A tenant could see controls for editing shared homes and then get a permission error after filling in a form. The server was enforcing a rule the page had failed to explain. Testing as a landlord alone would have missed that experience.

We also underestimated the difference between a working build and a working deployment. Docker could build successfully while the browser still could not reach the service. In November a query passed our unit tests and failed against PostgreSQL on the VM because the database interpreted an array of IDs as text. The [backend review](CODE_REVIEW_BACKEND.md) records the fix and the second run.

## What we learned

### About the technology

Moving from Rust to Express gave both sides of the application a common language. We still needed to agree on response fields and business rules. Even now, Settings includes an exact budget match while the backend summary uses a strict comparison. We should have started with one shared example for amounts below, equal to and above the limit.

### About working in a team

A screenshot of a failed action helped us understand what a tester had actually seen. For future merge requests we would include the account role, starting data and expected result alongside the screenshot. That would make it easier for someone else to repeat the test.

### About Scrum

The sprint goals helped us decide which work depended on earlier features. Collections made sense once we could store and compare several homes. The meeting schedule was less consistent around the autumn break, and we kept the same Scrum Master for Sprints 3 and 4. We would agree on cover before a break and record demo results while the deployed version is still available.

## Retrospective on the retrospectives

| Action from a review | What happened next |
| --- | --- |
| Sprint 1 called for persistent storage and a repeatable setup. | Sprint 2 connected the frontend to stored data and added Docker Compose. |
| Sprint 3 identified ownership and the readability of the map. | Sprint 4 added landlord permissions and replaced the poster map with a street map. |
| Sprint 4 asked for better recommendations and communication. | Sprint 5 added nearby service preferences and messages. Contact still depends on a listing owner or a known email. |
| Sprint 5 asked for more accurate assistant filtering. | Sprint 6 added checks for strict limits, including what “under €600” means. |

Following up was easier when an action described something we could demonstrate. “Improve usability” was harder to evaluate than “show how many homes fit after saving a budget.”

## If we had one more sprint

We would first fix the exact-budget inconsistency and rerun the comparison on a narrow phone. Then we would ask a new team member to start the application from an empty development environment. The current migrations assume an existing database schema, which makes the first setup harder than it should be.

## Suggestions for future teams

Keep one small example that everyone can run from the first sprint to the last. For us that would be the €800 budget and €780 home. Run it on the deployed version with a new account, save the result with the revision and date, and let someone who did not build the page explain what they see.
