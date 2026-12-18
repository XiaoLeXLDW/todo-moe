# Todo Moe maintenance

- Read [CONTEXT.md](CONTEXT.md) for task placement, capture, completion and sync. 文件夹, 清单 and 分组 map to Area, Project and Section. Use the existing store operations.
- Keep presentation in `apps/mobile/moe` and native Android effects in `apps/mobile/modules/moe-glass`. Start writes immediately and keep animation callbacks visual. Test failure, undo, recurrence and concurrent changes. Keep theme preferences local.
- Use the [brand adapter](docs/todo-moe/IDENTITY-AUDIT.md) for app identity and deep links. Keep upstream attribution, backup formats, provider names and user content intact.
- Follow the [Android build guide](docs/todo-moe/ANDROID-DELIVERY.md) and [Windows setup](docs/todo-moe/WINDOWS-BUILD.md). Use project-local tools, run date-sensitive tests with `TZ=UTC` and run the mobile suite separately from native compilation.
- Use `scripts/moe` and the `moe-*` workflows for upstream merges and releases. Preserve merge ancestry, source SHA, channel, increasing version codes and artifact hashes. Keep signing keys and sync credentials out of the repo and logs.
