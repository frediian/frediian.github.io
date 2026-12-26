# Frediian

[Web comercial](https://frediian.dev/) · [Identidad y logotipos](IDENTIDAD.md) · [Recomendaciones de interfaz](docs/RECOMENDACIONES-UI.md) · [Perfil profesional](https://cv.frediian.dev/)

La rama `main` publica la web comercial en GitHub Pages. Los clientes encuentran desarrollo a medida, datos y BI, nube y ciberseguridad, consultoría, productos con precios iniciales, trabajos publicados y casos privados. El enlace del pie lleva al perfil de Freddy Gordillo.

El único destino para selección es `https://cv.frediian.dev/`. Si el dominio todavía no responde, un aviso mantiene al visitante en Frediian. La entrega de documentos y los datos laborales privados pertenecen al servicio del perfil. Los archivos que se publiquen en este repositorio y sus ramas serán públicos.

## Editar y comprobar

```sh
python3 scripts/build_site.py
python3 -m http.server 4173 --bind 127.0.0.1
```

Abre [el sitio local](http://127.0.0.1:4173/). La compilación actualiza los fragmentos HTML y las versiones de los recursos. GitHub Actions la ejecuta en cada cambio de `main` mediante [build-site.yml](.github/workflows/build-site.yml). Mantén el archivo `CNAME` del dominio comercial.

| Cambio | Fuente |
| --- | --- |
| Portada, tres áreas, precios, consultoría, repositorios seleccionados y contacto | [index.html](index.html), fuera de los bloques generados |
| Proyectos en línea y casos privados | [content/projects.json](content/projects.json) y [plantillas](content/projects.templates.json) |
| Doce fichas compartibles y sus QR | [content/services.json](content/services.json) |
| Ejemplos conceptuales de arquitectura | [content/architecture.html](content/architecture.html) y [assets/architecture.js](assets/architecture.js) |
| Colores, fuentes y logotipos | [IDENTIDAD.md](IDENTIDAD.md) y [manual v3](docs/brand-v3/DESIGN.md) |
| Estilos, mensajes e interacción | [assets/styles.css](assets/styles.css) y [assets/app.js](assets/app.js) |

## Añadir capturas de las API del SRI

Los casos `sri-woocommerce` y `sri-xml` ya tienen descripción y tecnologías. El código de las API se mantiene privado. La descripción, las imágenes, los ejemplos y el JSON de este repositorio **son públicos**.

1. Prepara una captura con datos de prueba fuera del repositorio. Revisa también las pestañas del navegador, URL, nombres, identificadores, XML, claves de acceso, firmas, códigos QR y nombres de cliente. Para un diagrama C4 usa nombres funcionales y omite la infraestructura interna.
2. Instala Pillow si vas a adjuntar imágenes. Importa el archivo revisado con el comando de abajo. El texto de ejemplo es opcional y se puede actualizar por separado.
3. Comprueba la página local y `git diff`. Al publicar en `main` se regeneran los casos automáticamente.

```sh
python3 -m pip install Pillow
python3 scripts/add_evidence.py sri-xml --reviewed \
  --screenshot ../ejemplos/lote-prueba.png \
  --alt "Estado de validación y envío de un lote de prueba" \
  --example "El sistema recoge tres comprobantes de prueba, los valida y los envía al SRI en un lote."

python3 scripts/add_evidence.py sri-woocommerce --reviewed \
  --example "Un pedido de prueba pasa a facturación cuando se aprueba y se despacha."
```

El comando guarda un WebP estático de hasta 1600 px por lado, sin metadatos del original. Cada captura se añade a la galería del caso. El campo de ejemplo se sustituye al suministrar otro. El generador comprueba el formato y rechaza enlaces, correos y secuencias de diez o más dígitos en casos privados. La revisión de los datos visibles en la imagen corre por cuenta de quien publica.

Para añadir un producto público, copia la [plantilla pública](content/projects.templates.json) al catálogo. Verifica primero que el enlace HTTPS abra el producto. Guarda una captura WebP sin metadatos en `assets/proyectos/` y proporciona el texto alternativo. Usa un identificador único y conserva las anclas existentes.

## Contacto

Los botones preparan una consulta editable según el producto o servicio. [Activa el Worker de contacto](workers/contact-worker/README.md) en la ruta `frediian.dev/api/contact/*` para habilitar WhatsApp y correo con Turnstile. El portal descubre los canales disponibles al abrir el diálogo y permite copiar el borrador si el servicio está desactivado. La configuración pública solo contiene los indicadores de disponibilidad y la clave pública del widget.

El número se entrega al navegador después de la verificación para abrir WhatsApp. El mensaje de correo se envía desde el servidor a un destino fijo. Los secretos se configuran en Cloudflare.

## Pruebas y fichas para compartir

Con Python 3.10 o posterior y un entorno virtual activo, ejecuta las siguientes comprobaciones.

```sh
python3 -m pip install -r social/requirements.txt Pillow
python3 -m playwright install chromium
python3 -m unittest discover -s tests -v
npm run lint
npm run test:contact
```

Para usar un navegador instalado, define `CHROMIUM_EXECUTABLE` con su ruta. Las pruebas simulan el envío a WhatsApp, el portapapeles y el menú de compartir. También comprueban navegación por teclado, vistas móviles, anclas de QR, descargas, capturas y protección de los casos privados.

Si cambian las fichas, ejecuta `python3 scripts/generate-social.py`. El generador usa [la plantilla](social/template.html) para preparar doce PNG verticales de 1080 × 1920, el manifiesto y los QR en [assets/social](assets/social/). Los enlaces mantienen la descarga directa cuando el navegador no admite compartir archivos. Las fuentes locales incluyen sus [licencias](assets/fonts/).
