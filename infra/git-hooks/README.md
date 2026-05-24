# Git hooks

## prepare-commit-msg

Удаляет attribution Cursor из сообщения коммита:

- `Co-authored-by: Cursor <cursoragent@cursor.com>`
- `Made-with: Cursor`

Cursor добавляет эти строки на уровне IDE/CLI — cursor rule одного недостаточно.

## Установка (один раз на клон)

```bash
git config core.hooksPath infra/git-hooks
chmod +x infra/git-hooks/prepare-commit-msg
```

Проверка:

```bash
git config core.hooksPath   # → infra/git-hooks
```
