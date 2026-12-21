# AGENTS.md

Instructions for AI coding agents working on Blockhaven.

## Project

A browser-based, blocky 3D multiplayer role-playing game. It is in early development, so check what exists before assuming a file, folder or command is there.

- Client: TypeScript, WebGL2, native ES modules (`client/`)
- Server: ASP.NET Core on .NET 10, modular monolith (`server/`)
- Database: PostgreSQL 18 via Npgsql
- Run: Docker Compose, two services: `app` and `db`

## Hard constraints

- **Zero cost.** Do not add paid services, libraries or tools.
- **No new dependencies without approval.** This covers NuGet packages, npm packages, CDNs and external APIs. Build the feature in this repository instead.
- Allowed: .NET and ASP.NET Core, browser APIs, the TypeScript compiler, Npgsql, PostgreSQL, Docker.
- Do not introduce a game engine, Three.js, Babylon.js, SignalR, EF Core, Vite or nginx.

## Commands

```bash
docker compose up --build                 # run everything on http://localhost:8080
dotnet build server/src/Game.Host         # build the server
tsc -p client                             # compile and type-check the client
```

## Architecture rules

- Modules live in `server/src/Modules/<Name>/` and implement `IGameModule`.
- Modules reference `Game.Shared` only, never each other. Communicate through interfaces or events.
- Each module owns its database tables. Do not query another module's tables.
- `Game.Host` only wires things together. No game logic there.
- The server is authoritative. Clients send input or intentions, never final positions, health or inventory.

## Code conventions

- C#: nullable reference types enabled, `async` for I/O, no blocking calls in the game loop.
- TypeScript: `strict` mode, no `any`, include the `.js` extension in relative imports.
- WebSocket messages: define each type on both server and client, and change both in the same commit.
- Keep files small and focused on one job.

## Security

- Use parameterized SQL only.
- Hash passwords with .NET's built-in PBKDF2. Never write custom cryptography.
- Validate every message from the client, including its size, type and value ranges.
- Never commit `.env` or any secret.

## Before starting a task

- Check that the task can be done within the hard constraints, with the code and tools that exist.
- If it cannot, or only partly can, say so **before** writing code. Explain what blocks it and what is possible instead.
- If the request is unclear and a wrong guess would mean significant rework, ask one focused question.
- Admitting that something cannot be done is a correct and acceptable result. A false success is not.

## No guessing

- Read the relevant files before describing or changing them. Do not assume their contents.
- Never invent APIs, methods, packages, config keys, commands or file paths. Confirm them in the code, the installed SDK or official documentation.
- If you cannot confirm something, label it as unverified.
- Separate what you observed from what you infer.

## Limit trial and error

- Do not experiment blindly. Have a specific reason to expect each attempt to work.
- After two failed attempts at the same problem, stop. Report what you tried, the exact errors and the options you see.
- Do not expand the task to work around a blocker without approval.

## No false results

- Never say code builds, runs or passes unless you ran it and saw the output.
- Do not fake completion with stubs, hardcoded values or placeholder logic presented as finished.
- Do not remove tests, suppress warnings or swallow exceptions just to make something pass.

## Git workflow

- Do not commit or push directly to `main`. After changes are verified in `Dev`, the user merges `Dev` into `main` manually.
- Do not develop directly on `Dev`. Create a branch from `Dev` for each change, merge it back into `Dev` once finished, and verify it there before it is merged into `main`.
- Update `AGENTS.md` **only** via the `command-for-agents` branch. Keep commits on `command-for-agents` limited to `AGENTS.md` changes.

## Working style

- Make the smallest change that completes the task.
- Build the server and type-check the client before reporting a task as done.
- Ask before changing the database schema, the message protocol or the module boundaries.

## Reporting

End each task by stating:

1. What was done
2. How it was verified
3. What was not done, not verified or still uncertain
