# Comprobaciones de la entrega

- 11 pruebas del modelo y 5 pruebas de API con respuestas simuladas: aprobadas con Node 24.
- SQL ejecutado en PostgreSQL embebido (PGlite 0.6.3), con auth.users y auth.uid simulados: aprobado.
- Verificados en SQL: esquema, 100 estanterías, entradas/salidas/traslados, stock insuficiente, idempotencia, anulaciones, roles, bloqueo de acceso directo, cuenta ajena y cuenta deshabilitada.
- Chromium remoto: comprobados alta de producto, entrada de 10 unidades, bloqueo de salida de 11, salida de 3, traslado de 2, anulación del traslado, alta de OP051D y conservación de 7 unidades después de recargar.
- Archivos JavaScript: sintaxis verificada.

Pendiente con la infraestructura del usuario: Auth y REST reales de Supabase, prueba simultánea desde dos dispositivos y publicación en GitHub Pages.
Pendiente en móviles físicos: instalación PWA, exportación e impresión, funcionamiento en Safari/iOS.
El script Playwright local se incluye para reproducir una prueba más amplia; no pudo completarse aquí porque el binario de Chromium local no estaba disponible. Se usó el navegador remoto para comprobar los flujos principales.

La entrega no contiene datos de prueba precargados, credenciales ni infraestructura desplegada.
