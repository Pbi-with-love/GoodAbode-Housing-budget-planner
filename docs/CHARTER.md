# Project Charter

**Team:** GoodCode
**Date:** 2026-09-22  

---

## Project Goal

> A short, clear statement of what the team is building and why.

The team is building a small web app that helps a user plan a monthly budget: the user sets how much they want to spend in a month, and the app will later show whether planned costs fit inside that budget. The purpose is to provide a simple tool while practising a Scrum process and a Rust + React stack.

---

## Team Members & Roles

| Name | Role | Responsibilities |
|------|------|-----------------|
| TBD | Product Owner | Maintains backlog, defines priorities |
| TBD | Scrum Master (Sprint 1) | Facilitates ceremonies, removes blockers |
| TBD | Developer | |
| TBD | Developer | |
| TBD | Developer | |

> 📝 The Scrum Master role rotates every sprint. Update the Sprint Checklist accordingly.

---

## Ways of Working

- **Ceremonies:** Sprint Planning, Daily Scrum (min. 2 per week), Sprint Review, Retrospective
- **Communication:** TBD — to be agreed by the team
- **Meetings:** TBD — to be agreed by the team
- **Code Reviews:** Changes are proposed as GitLab merge requests and reviewed before merging
- **Branching Strategy:** Feature branches per issue (for example `feature/set-monthly-budget`); `main` is always deployable
- **Decision Making:** TBD — to be agreed by the team

---

## Definition of Done

A backlog item is considered **Done** when:

- [ ] Code is written and peer reviewed
- [ ] Tests are written and passing
- [ ] Feature is deployed to the development environment
- [ ] Documentation is updated if needed
- [ ] Product Owner has accepted the item

> ✏️ Agree on this as a team and do not change it mid-project without a documented reason.

---

## Stakeholders

| Stakeholder | Role | Interest |
|-------------|------|----------|
| [Lecturer name] | Client / Assessor | Project meets requirements and demonstrates Scrum practice |
| [Name] | Product Owner | Represents end-user needs |
| [Name] | End User | [Describe who will use the product] |

---

## Tools & Technologies

| Purpose | Tool |
|---------|------|
| Version Control | GitLab |
| Project Board | GitLab Issues |
| Issue Tracking | GitLab Issues |
| Communication | TBD |
| Frontend | React + Vite (TypeScript) |
| Backend | Rust (axum) |
| Database | None yet (in-memory only) |
| Deployment | Not set up yet |

---

## Initial Backlog

> Link to the GitLab issue board:  
> 🔗 https://gitlab.tamk.cloud/courses/software-project-5g00ft06/3006/sp-hephaestus/-/issues

High-level features planned for the project:

- [x] Set monthly budget
- [x] Show budget status
- [x] Add housing option
- [x] Calculate monthly cost

---

*This document should be agreed on by the whole team at the start of the project and reviewed at the beginning of each sprint.*
