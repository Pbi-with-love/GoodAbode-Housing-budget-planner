# Project charter — GoodAbode

**Team** GoodCode (Hephaestus), TAMK

**Project period** September–December 2026
**Original charter** 22 September 2026 · **Scope reviewed** 16 December 2026

## Project goal

A student comparing two Tampere flats might choose the cheaper rent and overlook utilities. We wanted the student to see the monthly total and the money left in their housing budget before deciding which landlord to contact.

Our primary users are students and other renters with a limited budget, especially people moving to Tampere for the first time. Landlords supply listing details. Administrators maintain the shared catalogue. The course lecturer assesses the project and peer testers give feedback on the user experience.

## Scope and success criteria

The first prototype answered one question for one home. Our minimum viable product extended that calculation to a list of homes. A renter should be able to:

1. Set a personal budget and find the same amount after signing in again.
2. Browse homes on a map and see the rent, utilities and internet behind each total.
3. Compare two or three homes and see the difference between each total and the budget.
4. Narrow the search without overwriting the saved budget.

For example, saving €800 and selecting a home costing €690 + €70 + €20 should leave €20. We use this example in the [test plan](TEST_PLAN.md).

Later sprints added collections, landlord tools, recommendations, private messages, an AI assistant and community groups. Rent payments, contract signing, verified live vacancies, scheduled public transport journeys and a full household budget stayed outside the project. Collections save existing listings. A private entry for a home found elsewhere was left for a future decision.

## Team members and roles

Responsibilities overlapped. These examples describe contributions across the project rather than exclusive ownership.

| Member | Examples of work |
| --- | --- |
| Anh Tai Mai | Backend integration, listing and account services, assistant and community work |
| Thomas Laranjo | First budget and cost calculations, Docker and CI, distance and nearby service recommendations |
| Junqi Wang | Housing discovery, account and housing pages, favourites and collections |
| Hangzheng Yi | Frontend testing, comparison, settings, maps, messaging and assistant interfaces |

The Scrum Master facilitated each sprint and prepared the course deliverable. The role changed between members, with Hangzheng covering two consecutive sprints.

## Ways of working

- Start planning with the [issue board](https://gitlab.tamk.cloud/courses/software-project-5g00ft06/3006/sp-hephaestus/-/boards). Record stories, tasks and bugs in [GitLab Issues](https://gitlab.tamk.cloud/courses/software-project-5g00ft06/3006/sp-hephaestus/-/issues). Move items through Backlog, In Progress and Done. The sprint PDF summarises the work for Moodle.
- Use the group chat for short updates and blockers. Discuss changes affecting both sides of the API together and record the agreed behaviour in the issue or merge request.
- Plan two working weeks per sprint, with at least two short Scrum meetings per week. Use the review to show the working flow and the retrospective to choose an improvement and an owner. The October break interrupted Sprint 2.
- Work on feature branches. Open a GitLab merge request describing the change, how to test it and any migration required. Ask another member to review before merging. Check the pipeline and resolve feedback.
- When scope changes, prioritise the affordability workflow. A new recommendation or communication feature should still let the user find and compare homes if the external service is unavailable.

## Definition of Done

A story is ready to close when the team can answer yes to each question.

- Does it meet the issue’s acceptance criteria, including invalid input and permission checks where relevant?
- Has another member reviewed the change?
- Do the relevant automated tests pass, and has the flow been checked in the development environment?
- Are setup instructions, API changes and migrations documented where needed?
- Has the person responsible for accepting the story confirmed the result?

## Initial backlog and sprint records

The first four issues were [#3 set a budget](https://gitlab.tamk.cloud/courses/software-project-5g00ft06/3006/sp-hephaestus/-/issues/3), [#4 enter a home](https://gitlab.tamk.cloud/courses/software-project-5g00ft06/3006/sp-hephaestus/-/issues/4), [#5 calculate the total](https://gitlab.tamk.cloud/courses/software-project-5g00ft06/3006/sp-hephaestus/-/issues/5) and [#6 show affordability](https://gitlab.tamk.cloud/courses/software-project-5g00ft06/3006/sp-hephaestus/-/issues/6). The original prototype used Rust and held values in memory. The [architecture decisions](ARCHITECTURE.md) explain how that changed.

| Sprint | Scrum Master | Focus |
| --- | --- | --- |
| [1](SPRINT_%5B1%5D_CHECKLIST.md) | Thomas Laranjo | First calculation and forms |
| [2](SPRINT_%5B2%5D_CHECKLIST.md) | Junqi Wang | Persistent data, Docker and CI |
| [3](SPRINT_%5B3%5D_CHECKLIST.md) | Hangzheng Yi | Accounts, map and comparison |
| [4](SPRINT_%5B4%5D_CHECKLIST.md) | Hangzheng Yi | Listing ownership, photos and collections |
| [5](SPRINT_%5B5%5D_CHECKLIST.md) | Junqi Wang | Nearby services, communication and peer feedback |
| [6](SPRINT_%5B6%5D_CHECKLIST.md) | Tai Mai | Reliability, final demo and handover |
