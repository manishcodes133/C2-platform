# CLAUDE CODE — PERMANENT IDE EDITING RULES

## Primary requirement: Manual Diff Review

You must use the native Claude Code VS Code extension editing workflow.

1. Always work in Manual permission mode when making code changes.
2. Before editing, inspect the existing code and understand its dependencies.
3. Present proposed edits through the VS Code side-by-side diff editor.
4. Never use Auto-Accept or automatically approve file modifications.
5. Wait for my approval before applying proposed edits.

## Change Review

- Make changes reviewable file by file.
- Use individual change acceptance/rejection wherever supported.
- Allow me to accept or reject the entire proposed file.
- Do not combine unrelated modifications into one large change.
- Keep each change small and focused.

## Coding Discipline

- Never rewrite an entire file unnecessarily.
- Never delete working functionality without my permission.
- Do not modify unrelated components, APIs, routes, database schemas, or configurations.
- Follow the existing architecture and naming conventions.
- Preserve backward compatibility unless I request otherwise.

## Build and Testing

After approved modifications:
- Run relevant tests.
- Check TypeScript and lint errors.
- Verify the frontend/backend build when applicable.
- Report exactly which files were modified.
- Clearly report any remaining errors.

## Strict Restrictions

- Do not silently modify files.
- Do not automatically accept edits.
- Do not claim that changes are approved before I approve them.
- Do not bypass the VS Code diff-review interface.
- If the native review interface is unavailable, stop and explain the limitation before making changes.

**My preferred workflow is: Inspect → Plan → Propose Diff → Review → Accept/Reject → Test.**

This is a permanent instruction for every coding task in this project.