# SCREENREC 🎥

> **Grabador de pantalla profesional con superpoderes**

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

---

## 📌 Descripción

**SCREENREC** es una aplicación web de nivel premium diseñada para creadores de contenido, diseñadores web y desarrolladores. Permite grabar la pantalla en **alta calidad** (hasta 4K) con configuraciones avanzadas de **orientación, resolución, FPS y bitrate**, todo directamente desde el navegador sin necesidad de instalar software adicional.

### ✨ Características Principales

- **🪟 Fuente de Captura**: Pantalla, ventana o pestaña. El navegador abre su selector en esa sección y siempre pide confirmarlo.
- **⏸️ Pausa**: El tiempo en pausa no se graba ni se descuenta del plan gratuito.
- **🎯 Orientación Dual**: Horizontal (16:9) para YouTube o Vertical (9:16) para Reels/TikTok.
- **📏 Resolución Escalonada**: 1080p (Full HD), 1440p (2K), 2160p (4K).
- **⚡ Tasa de Fotogramas**: 30 FPS (estándar) o 60 FPS (ultra fluido).
- **🎚️ Bitrate Ajustable**: 8 Mbps (Alta), 16 Mbps (Muy alta), 30 Mbps (Máxima).
- **🎬 Formatos de Salida**: MP4 (H.264) o WebM (VP9/VP8) con **fallback inteligente**.
- **🔊 Audio del Sistema**: Opción para incluir o excluir el audio de la pestaña (solo en Chrome, Edge y similares).
- **🎙️ Micrófono**: Narra con tu voz, mezclada con el audio del sistema, con selector de dispositivo y medidor de nivel.
- **🖥️ Vista Previa en Vivo**: Visualización en tiempo real de lo que se está grabando.
- **🎞️ Reproductor Integrado**: Revisa el video antes de descargarlo.
- **💾 Gestión de Archivos**: Descargar o descartar el video con nombre automático.
- **📷 Cámara (Pro)**: Tu imagen en círculo sobre el vídeo, con posición y tamaño a elegir.
- **🧑‍🏫 Modo creador (Pro)**: Cuenta atrás antes de grabar.
- **📚 Grabaciones**: Las grabaciones se guardan en el navegador; no se suben a ningún servidor.
- **🔒 Bloqueo de Controles**: Evita cambios accidentales durante la grabación.
- **🌗 Modo claro y oscuro**: Oscuro por defecto; se cambia en el menú o en Ajustes, donde también puede seguir al sistema.
- **📱 Diseño Responsive**: Se adapta al tamaño de la ventana. Grabar requiere un ordenador; en el móvil se muestra una pantalla para enviarse el enlace.

---

## 🚀 Instalación y Uso

### Requisitos

- **Node.js 22.12 o posterior** (solo para desarrollar).
- **Navegador moderno**: Google Chrome, Microsoft Edge o Firefox (recomendado Chrome para mejor soporte de MP4).
- **Permisos**: La aplicación requiere permiso para acceder a la pantalla y al audio del sistema.

### Instalación Local

1. **Clonar el repositorio**:

   ```bash
   git clone https://github.com/eslendere3official-stack/Grabador-de-pantalla.git
   cd Grabador-de-pantalla
   ```

2. **Instalar dependencias**:

   ```bash
   npm install
   ```

3. **Iniciar el servidor de desarrollo**:

   ```bash
   npm run dev
   ```

   > La aplicación se abrirá automáticamente en `http://localhost:5173`.

4. **Build para producción**:
   ```bash
   npm run build
   ```
   > Los archivos generados estarán en la carpeta `dist/`.

### Activar los pagos

El plan Pro se cobra con [Polar](https://polar.sh), que entrega a cada cliente una clave de licencia. Mientras no esté configurado, la app muestra Pro como «Muy pronto» y nadie puede activarlo.

1. Crea una organización en Polar y completa la verificación para recibir pagos.
2. En **Benefits**, crea un beneficio de tipo **License Keys** con un límite de activaciones (por ejemplo, 3 dispositivos).
3. Crea el producto de suscripción mensual con ese beneficio y el mismo precio que `PRO.priceLabel`.
4. Crea un **Checkout Link** para el producto.
5. Copia el enlace y el identificador de la organización en `POLAR`, dentro de `src/config/constants.ts`. Los dos son públicos; no pongas nunca un token de acceso en este código.

La licencia se comprueba desde el navegador, sin servidor propio. Es suficiente para la mayoría de usuarios, pero alguien con conocimientos técnicos puede saltársela.

### Despliegue

Cada push a `develop` o `main` pasa las comprobaciones de `.github/workflows/ci.yml` y, si todo está bien, **publica la web en GitHub Pages**. Fusionar un pull request en `develop` equivale a publicarlo.

---

## 📂 Estructura del Proyecto

```
.
├── index.html            # Página principal
├── public/               # Logo e icono
└── src/
    ├── index.ts          # Punto de entrada
    ├── config/           # Constantes, plan, textos e iconos
    ├── core/             # Grabador, streams, reloj de dibujo, biblioteca, uso y licencia
    ├── ui/               # Dashboard y componentes
    ├── utils/            # Formato, detección y limpieza
    ├── types/            # Tipos TypeScript
    └── styles/           # Estilos
```

Las pruebas (`*.test.ts`) están junto al código que comprueban.

---

## 🛠️ Tecnologías Utilizadas

| Tecnología | Uso                              |
| ---------- | -------------------------------- |
| TypeScript | Lenguaje principal               |
| Vite       | Bundler y servidor de desarrollo |
| Vitest     | Pruebas                          |
| ESLint     | Linting                          |
| Prettier   | Formateo de código               |

Las versiones exactas están en `package.json`.

### APIs del Navegador

- [`navigator.mediaDevices.getDisplayMedia()`](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia): Captura de pantalla.
- [`Canvas API`](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API): Procesamiento de video (recorte, escalado).
- [`MediaRecorder API`](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder): Grabación de video.
- [`AudioContext API`](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext): Manejo de audio.

---

## 🧪 Testing

```bash
npm test -- --run      # Pruebas (con el navegador simulado)
npm run typecheck      # Tipos
npm run lint           # ESLint
npm run format:check   # Prettier
```

Las pruebas no graban vídeo real. Antes de publicar cambios en el grabador, haz una grabación en Chrome **cambiando a otra pestaña** y comprueba que el vídeo no se congela.

---

## 📜 Licencia

Este proyecto está bajo la **Licencia MIT**. Consulta el archivo [LICENSE](LICENSE) para más detalles.

---

## 🤝 Contribuir

¡Las contribuciones son bienvenidas! Sigue estos pasos:

1. **Forkea el repositorio**.
2. **Crea una rama** (`git checkout -b feature/nueva-funcionalidad`).
3. **Haz commit** de tus cambios (`git commit -m "Añade nueva funcionalidad"`).
4. **Push** a la rama (`git push origin feature/nueva-funcionalidad`).
5. **Abre un Pull Request**.

### Reglas de Contribución

- **Código limpio**: Sigue las reglas de ESLint y Prettier.
- **TypeScript**: Usa tipado estricto.
- **Tests**: Añade pruebas para nuevas funcionalidades.
- **Documentación**: Actualiza el README si es necesario.

---

## 📞 Soporte

Si encuentras un error o tienes una sugerencia, abre un **Issue** en el repositorio:

[🐛 Reportar Issue](https://github.com/eslendere3official-stack/Grabador-de-pantalla/issues)

---

## 🎯 Hoja de Ruta (Roadmap)

- [x] Grabación básica de pantalla.
- [x] Configuración de orientación (horizontal/vertical).
- [x] Ajuste de resolución, FPS y bitrate.
- [x] Inclusión de audio del sistema.
- [x] Vista previa en vivo.
- [x] Reproductor integrado.
- [x] Cámara web y micrófono sobre la grabación.
- [x] Biblioteca de grabaciones.
- [ ] **Shortcuts de teclado** (Ctrl+Shift+R para grabar).
- [ ] **Modo "Sin interfaz"** (ocultar controles durante grabación).
- [ ] **Exportación a Google Drive/Dropbox**.
- [ ] **Subtítulos automáticos** (usando Web Speech API).
- [ ] **Filtros de video** (brillo, contraste, etc.).

---

## 🏆 Agradecimientos

- A la comunidad de **MDN Web Docs** por la documentación de las APIs.
- A **Vite** por su velocidad y simplicidad.
- A **TypeScript** por hacer el código más robusto.

---

> **Hecho con ❤️ y TypeScript**
> © 2024-2026 [eslendere3official-stack](https://github.com/eslendere3official-stack)
