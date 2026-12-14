# Óptima LED · Control de inventario

HTML5 + CSS + JavaScript, sin compilación ni dependencias de navegador.

1. Consulta GUIA.html para publicar en GitHub Pages, configurar Supabase y crear usuarios.
2. Ejecuta supabase.sql en una base nueva. Rellena config.js con URL + clave publicable.
3. Crea cuentas y membresías (admin/operator/reader). Nunca publiques claves secretas.
4. Publica el contenido de esta carpeta en la raíz del repositorio.

Prueba local: `python3 -m http.server 8080`, abre http://localhost:8080 y pulsa «Probar en este dispositivo».
El modo local usa localStorage y no se comparte. El modo compartido necesita Supabase.

Pruebas del modelo: `node --test tests/model.test.mjs`.
Pruebas visuales/interacción: ver tests/browser.py (requiere Python Playwright y Chromium).

Excel: CSV UTF-8; PDF: impresión del navegador. La app incluye manifest y service worker.
No se han creado cuentas ni desplegado infraestructura en nombre del usuario.

Pruebas SQL: `npm install` y `npm run test:database` (PGlite 0.6.3, solo desarrollo).
El navegador usa únicamente módulos propios; no necesita npm para funcionar.
