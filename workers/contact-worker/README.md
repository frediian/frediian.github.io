# Activar WhatsApp y correo en frediian.dev

La página se sirve desde GitHub Pages. Cloudflare intercepta únicamente `https://frediian.dev/api/contact/*`. No se necesita otro subdominio. En ausencia del Worker, el archivo estático [config.json](../../api/contact/config.json) mantiene los canales desactivados y permite copiar un borrador de la consulta. No guardes datos de contacto ni claves en ese archivo.

## 1. Preparar Cloudflare

- Comprueba que el DNS de `frediian.dev` ya pasa por el proxy de Cloudflare y que ninguna regla existente ocupa la ruta de contacto. Mantén el origen actual de GitHub Pages.
- En Turnstile, crea un widget administrado para el dominio exacto `frediian.dev`. Conserva la clave del sitio y la clave secreta en Cloudflare. El navegador necesita la primera para completar la verificación.
- Para el envío de correo, verifica el dominio remitente en Resend y genera una clave limitada a envíos. El canal de WhatsApp se puede activar de forma independiente.

## 2. Desplegar el código y los secretos

Desde una copia de la rama `main`, instala Node.js 22 o posterior. Los comandos toman los valores de forma interactiva. Evita escribirlos en el historial de la terminal, la web, GitHub o el chat.

```sh
cd workers/contact-worker
npx wrangler@4 login
npx wrangler@4 deploy --dry-run
npx wrangler@4 deploy
npx wrangler@4 secret put TURNSTILE_SITE_KEY
npx wrangler@4 secret put TURNSTILE_SECRET_KEY
npx wrangler@4 secret put WHATSAPP_NUMBER
npx wrangler@4 secret put CONTACT_EMAIL
npx wrangler@4 secret put EMAIL_FROM
npx wrangler@4 secret put RESEND_API_KEY
```

| Variable | Contenido |
| --- | --- |
| `TURNSTILE_SITE_KEY` | Clave pública del widget para el sitio. |
| `TURNSTILE_SECRET_KEY` | Clave privada del mismo widget. |
| `WHATSAPP_NUMBER` | Número de empresa con indicativo internacional, solo dígitos. |
| `CONTACT_EMAIL` | Dirección fija en la que Frediian recibe consultas. |
| `EMAIL_FROM` | Dirección de envío verificada en Resend, sin nombre ni corchetes. |
| `RESEND_API_KEY` | Clave de envío del proveedor. |

Como alternativa, conecta el repositorio a Workers Builds con la rama `main`, el directorio `workers/contact-worker` y el comando `npx wrangler@4 deploy`. Registra las seis variables en la configuración de ejecución del Worker. El dominio de la ruta y el límite de frecuencia se definen en [wrangler.toml](wrangler.toml). Excluye `/api/contact/*` de cualquier regla que fuerce el almacenamiento en caché.

## 3. Comprobación

1. Abre [la configuración pública](https://frediian.dev/api/contact/config.json). Con el servicio activo devuelve `active`, la clave **pública** del widget y los indicadores de disponibilidad de WhatsApp y correo. Si solo aparece `{"active":false}`, comprueba la ruta, las variables y el límite de solicitudes.
2. Abre una consulta en la web. Cada cambio de canal requiere una nueva verificación. Una solicitud sin una prueba válida debe rechazarse antes de abrir WhatsApp o de contactar al proveedor de correo.
3. Comprueba que la URL de WhatsApp solo se entrega tras verificar al visitante. La persona que continúa hacia WhatsApp puede ver el número. El destinatario de correo solo lo conoce el servidor y el proveedor de envío.
4. Ejecuta `npm run test:contact` desde la raíz. Las pruebas simulan las solicitudes externas.

## Límites

El Worker revisa origen, tipo y tamaño del mensaje, valida Turnstile en el servidor y exige que el dominio y la acción coincidan con el canal. El límite configurado admite cinco intentos por minuto por IP en cada ubicación de Cloudflare. Los mensajes se envían a un destinatario fijo. Este Worker no almacena consultas ni entrega documentos.

La protección reduce la automatización abusiva. Las revisiones anteriores del repositorio y las copias descargadas antes del cambio siguen siendo accesibles para quien las conserve. Si un dato ya publicado debe permanecer reservado, utiliza un nuevo destino comercial.
