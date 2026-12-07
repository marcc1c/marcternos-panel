# Marcternos — Matriz RBAC

## Principio

Los **roles preset** son atajos convenientes. El sistema de autorización real evalúa **permisos granulares** asignados al usuario (y, cuando exista scope, a una instancia concreta).

Ejemplos que deben ser posibles:

- Solo `instance.start`
- Solo `instance.start` + `instance.stop`
- Operator completo en la instancia A y Viewer en la B

## Permisos (catálogo MVP)

Prefijo sugerido en código: `marcternos.*` omitido abajo por brevedad.

| Permiso | Descripción |
|---------|-------------|
| `instance.view` | Ver listado/detalle/estado de instancias |
| `instance.create` | Crear instancias |
| `instance.update` | Editar metadatos/config de instancia |
| `instance.delete` | Eliminar instancia y datos asociados |
| `instance.start` | Arrancar contenedor Minecraft |
| `instance.stop` | Parar contenedor |
| `instance.restart` | Reiniciar contenedor |
| `console.read` | Ver salida de consola / logs en vivo |
| `console.write` | Enviar comandos a la consola |
| `players.view` | Ver jugadores / listas |
| `players.manage` | Kick, ban, pardon, op, deop, whitelist |
| `files.view` | Explorar archivos de la instancia |
| `files.manage` | Subir, editar, borrar, renombrar |
| `backups.view` | Listar / descargar backups |
| `backups.manage` | Crear, restaurar, borrar backups |
| `settings.view` | Ver settings globales del panel |
| `settings.manage` | Cambiar settings globales (defaults JVM, paths, etc.) |
| `users.view` | Ver usuarios y sus permisos |
| `users.manage` | Crear/editar usuarios, roles y grants |
| `panel.version` | Ver versión del panel (público autenticado; también en footer) |

### Scope

| Scope | Significado |
|-------|-------------|
| `global` | Aplica a todas las instancias / panel |
| `instance:<id>` | Solo a esa instancia |

Un grant es: `{ userId, permission, scope }`.  
Si hay grant global y por instancia, se unen (OR). Deny explícito queda fuera del MVP (solo allow-list).

## Presets de rol

| Permiso | Owner | Admin | Operator | Viewer | Friend* |
|---------|:-----:|:-----:|:--------:|:------:|:-------:|
| `instance.view` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `instance.create` | ✓ | ✓ | | | |
| `instance.update` | ✓ | ✓ | | | |
| `instance.delete` | ✓ | ✓ | | | |
| `instance.start` | ✓ | ✓ | ✓ | | ✓ |
| `instance.stop` | ✓ | ✓ | ✓ | | opcional |
| `instance.restart` | ✓ | ✓ | ✓ | | |
| `console.read` | ✓ | ✓ | ✓ | ✓ | |
| `console.write` | ✓ | ✓ | ✓ | | |
| `players.view` | ✓ | ✓ | ✓ | ✓ | |
| `players.manage` | ✓ | ✓ | ✓ | | |
| `files.view` | ✓ | ✓ | | | |
| `files.manage` | ✓ | ✓ | | | |
| `backups.view` | ✓ | ✓ | | | |
| `backups.manage` | ✓ | ✓ | | | |
| `settings.view` | ✓ | ✓ | | | |
| `settings.manage` | ✓ | | | | |
| `users.view` | ✓ | | | | |
| `users.manage` | ✓ | | | | |
| `panel.version` | ✓ | ✓ | ✓ | ✓ | ✓ |

\* **Friend / Custom:** preset de partida mínimo (p. ej. `instance.view` + `instance.start`). El Owner puede añadir/quitar permisos uno a uno (p. ej. añadir `instance.stop` sin dar consola).

## Modelo de datos (orientativo)

```text
User
RolePreset (opcional, plantilla)
UserPermissionGrant {
  userId
  permission   // string del catálogo
  scopeType    // 'global' | 'instance'
  instanceId   // null si global
}
```

Al autenticar, la API resuelve el set efectivo de permisos y lo usa en guards por ruta/acción.

## UI MVP-lite

- Pantalla usuarios: asignar preset **o** checklist de permisos.
- Asignación **por instancia:** soportada en modelo; UI puede empezar con grants globales + un selector “todas / esta instancia” en el mismo formulario.
- Nunca ocultar solo botones en cliente: la API debe rechazar sin permiso (403).
