/**
 * All Cancún Comercios — Panel
 *
 * Cuatro pestañas, una sola app:
 *   Tienda   → tu negocio, su foto, sus datos, publicar
 *   Menú     → tus productos
 *   Pedidos  → lo que te compran
 *   Ajustes  → tu cuenta y tus datos
 *
 * La app no decide nada por sí sola: la base dice quién vende y qué
 * tienda es suya. Si alguien intenta tocar el negocio de otro, RLS lo
 * rechaza.
 */

import { content, ico } from "./content.js";
import { escape } from "../shared/escape.js";
import { signInWithProvider, signOut, getProfile } from "../shared/supabase.js";
import { comprimirImagen, pesoTexto } from "../shared/imagen.js";
import { rutaFoto, subirFoto, borrarFoto, rutaDesdeUrl } from "../shared/fotos.js";
import {
  getMiNegocio,
  crearNegocio,
  actualizarNegocio,
  publicarNegocio,
  getProductos,
  getCategorias,
  crearCategoria,
  renombrarCategoria,
  borrarCategoria,
  crearProducto,
  actualizarProducto,
  alternarDisponible,
  borrarProducto,
  eliminarNegocio,
  guardarFotoNegocio,
  guardarFotoProducto,
} from "../shared/negocio.js";

import {
  loginHTML,
  loadingHTML,
  drawerHTML,
  topbarHTML,
  sinNegocioHTML,
  tiendaHTML,
  estaAbierto,
} from "./views.js";
import { menuHTML, pedidosHTML } from "./views-menu.js";
import { initial, fotoMenu } from "./bits.js";
import { ajustesHTML } from "./views-ajustes.js";
import { negocioFormHTML } from "./views-form-negocio.js";
import { productoFormHTML } from "./views-form-producto.js";

/** Monta el panel. Devuelve la función de limpieza. */
export async function mountPanel(root, { session, onSignedOut, topbar } = {}) {
  if (!root) return () => {};

  let cleanup = [];
  let tab = "tienda";

  const reset = () => {
    cleanup.forEach((fn) => fn());
    cleanup = [];
  };

  const on = (node, event, handler) => {
    if (!node) return;
    node.addEventListener(event, handler);
    cleanup.push(() => node.removeEventListener(event, handler));
  };

  const hideChrome = () => {
    if (topbar) {
      topbar.hidden = true;
      topbar.innerHTML = "";
    }
    closeMenu();
  };

  /* ---------- Menú lateral ----------
     El menú se CREA al abrirlo y se DESTRUYE al cerrarlo. No queda
     ningún nodo en el DOM mientras está cerrado, así que no hay forma
     de que su texto aparezca en la página si el CSS no carga o si el
     navegador tiene una versión vieja en caché. El estado vive en
     `menuAbierto`, no en el DOM. */
  const menuLayer = () => (root.parentElement || document.body);
  let menuAbierto = false;
  let limpiarMenu = [];

  function desmontarMenu() {
    limpiarMenu.forEach((fn) => fn());
    limpiarMenu = [];
    const layer = menuLayer();
    const drawer = layer.querySelector("[data-cm-drawer]");
    const overlay = layer.querySelector("[data-cm-overlay]");
    if (drawer) drawer.remove();
    if (overlay) overlay.remove();
    menuAbierto = false;
  }

  function montarMenu(nombre, sub, foto) {
    desmontarMenu();
    const layer = menuLayer();

    const overlay = document.createElement("div");
    overlay.className = "cm-overlay is-open";
    overlay.setAttribute("data-cm-overlay", "");

    layer.insertAdjacentHTML("beforeend", drawerHTML({ activa: tab, nombre, sub, foto }));

    /* Si la URL de la foto ya no existe, el círculo no se queda roto:
       vuelve a la inicial. Una imagen quebrada en la cabecera del menú
       se ve peor que no tener foto. */
    const avatar = layer.querySelector("[data-cm-avatar]");
    if (avatar) {
      avatar.addEventListener("error", () => {
        const span = document.createElement("span");
        span.className = "cm-drawer__avatar";
        span.setAttribute("aria-hidden", "true");
        span.textContent = initial(nombre);
        avatar.replaceWith(span);
      }, { once: true });
    }

    layer.appendChild(overlay);

    const drawer = layer.querySelector("[data-cm-drawer]");
    if (drawer) {
      drawer.classList.add("is-open");
      drawer.setAttribute("aria-hidden", "false");
      drawer.setAttribute("role", "dialog");
      drawer.setAttribute("aria-modal", "true");
    }

    const cerrar = () => setMenu(false);
    overlay.addEventListener("click", cerrar);

    if (drawer) {
      drawer.querySelectorAll("[data-cm-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (btn.dataset.cmTab === tab) {
            setMenu(false);
            return;
          }
          tab = btn.dataset.cmTab;
          render();
        });
      });

      drawer.querySelectorAll("[data-cm-menu-close]").forEach((btn) => {
        btn.addEventListener("click", cerrar);
      });

      /* Al abrir, el foco entra en el menú: navegable con teclado */
      const primero = drawer.querySelector("[data-cm-tab].is-active") || drawer.querySelector("[data-cm-tab]");
      if (primero && typeof primero.focus === "function") primero.focus();
    }

    limpiarMenu.push(() => overlay.removeEventListener("click", cerrar));
    menuAbierto = true;
  }

  function setMenu(open, nombre = "", sub = "", foto = "") {
    if (open === menuAbierto) return;
    if (open) {
      montarMenu(nombre, sub, foto);
    } else {
      desmontarMenu();
    }
    if (topbar) {
      const trigger = topbar.querySelector("[data-cm-menu-open]");
      if (trigger) trigger.setAttribute("aria-expanded", open ? "true" : "false");
    }
  }

  function closeMenu() {
    desmontarMenu();
  }

  function onMenuKey(ev) {
    if (ev.key === "Escape" && menuAbierto) setMenu(false);
  }

  /* ---------- Sin sesión: login ---------- */
  if (!session) {
    hideChrome();
    root.innerHTML = loginHTML();
    const loginBtn = root.querySelector("[data-cm-login]");

    on(loginBtn, "click", async () => {
      loginBtn.setAttribute("disabled", "true");
      const { error } = await signInWithProvider("google");
      if (error) {
        showMsg(root, error);
        loginBtn.removeAttribute("disabled");
      }
    });

    return reset;
  }

  /* Esc cierra el menú. Se registra una sola vez por montaje. */
  document.addEventListener("keydown", onMenuKey);
  cleanup.push(() => document.removeEventListener("keydown", onMenuKey));

  /* ---------- Con sesión ---------- */
  const userId = session.user?.id;
  const nombreCuenta =
    session.user?.user_metadata?.full_name ||
    session.user?.user_metadata?.name ||
    "";
  const email = session.user?.email || "";

  async function render() {
    reset();
    hideChrome();
    /* Cada cambio de pestaña abre arriba, no a media página */
    root.scrollTop = 0;
    root.innerHTML = loadingHTML();

    const [{ profile }, { negocio }] = await Promise.all([
      getProfile(userId),
      getMiNegocio(userId),
    ]);

    /* Sin negocio: solo una cosa que hacer */
    if (!negocio) {
      await salirDelSplash();
      root.innerHTML = sinNegocioHTML();
      on(root.querySelector("[data-cm-nuevo-negocio]"), "click", () =>
        openFormNegocio(null)
      );
      return;
    }

    /* Con negocio: cabecera + pestaña + barra inferior */
    const productos =
      tab === "menu" ? (await getProductos(negocio.id)).productos : [];
    const categorias =
      tab === "menu" ? (await getCategorias(negocio.id)).categorias : [];
    const perfil = profile;

    await salirDelSplash();
    paintTopbar(negocio, perfil);

    closeMenu();
    paintTab(negocio, productos, perfil, categorias);
  }

  /* Funde la transición de carga antes de mostrar contenido. Si el sistema
     pide menos movimiento, no espera: cambia de golpe. */
  function salirDelSplash() {
    const boot = root.querySelector("[data-cm-boot]");
    if (!boot) return Promise.resolve();

    const sinMovimiento =
      typeof matchMedia === "function" &&
      matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (sinMovimiento) return Promise.resolve();

    boot.classList.add("is-done");
    return new Promise((listo) => {
      let hecho = false;

      /* Solo cuenta la animación del splash, no la del logo o el halo */
      const alTerminar = (ev) => {
        if (ev.target === boot && ev.animationName === "cm-boot-out") terminar();
      };

      const terminar = () => {
        if (hecho) return;
        hecho = true;
        boot.removeEventListener("animationend", alTerminar);
        listo();
      };

      boot.addEventListener("animationend", alTerminar);
      /* Si la animación no llega (pestaña en segundo plano), no bloquea */
      setTimeout(terminar, 400);
    });
  }

  /* ---------- Cabecera ---------- */
  function paintTopbar(negocio, profile) {
    if (!topbar) return;
    topbar.hidden = false;

    const titulos = {
      tienda: content.tienda.title,
      menu: content.menu.title,
      pedidos: content.pedidos.title,
      ajustes: content.ajustes.title,
    };

    topbar.innerHTML = topbarHTML({
      titulo: titulos[tab] || content.tienda.title,
      subtitulo: negocio.nombre,
      abierto: tab === "tienda" ? estaAbierto(negocio) : null,
    });

    /* El estado también al cargar, no solo al tocar el switch */
    aplicarEstadoAtencion(estaAbierto(negocio));

    /* La cara del menú es la foto de Gmail de la persona: el menú abre
       con "tu cuenta", no con el local. Si no hay foto de Google, cae al
       logo del negocio y, si tampoco, a la inicial. */
    const menuDatos = {
      nombre: nombreCuenta || content.accountFallback,
      sub: [negocio.nombre, email].filter(Boolean).join(" · "),
      foto: fotoMenu({
        perfil: profile,
        meta: session.user?.user_metadata || {},
        negocio,
      }),
    };

    on(topbar.querySelector("[data-cm-menu-open]"), "click", () =>
      setMenu(true, menuDatos.nombre, menuDatos.sub, menuDatos.foto)
    );

    /* Interruptor de atención (abierto / cerrado) de la cabecera.
       Por ahora es solo visual: cambia en pantalla y no guarda nada.
       Cuando se conecte a Supabase, aquí va el update de negocio.abierto. */
    on(topbar.querySelector("[data-cm-atencion]"), "click", (ev) => {
      const btn = ev.currentTarget;
      const encendido = btn.classList.toggle("is-on");
      btn.setAttribute("aria-checked", encendido ? "true" : "false");

      const texto = btn.querySelector("[data-cm-atencion-texto]");
      if (texto) {
        texto.textContent = encendido
          ? content.tienda.atencionAbierto
          : content.tienda.atencionCerrado;
      }

      aplicarEstadoAtencion(encendido);
    });
  }

  /**
   * El interruptor es la única señal de atención: nada de grises ni velos.
   * Aquí solo se marca el estado del negocio para que el panel pueda
   * reaccionar sin ensuciar la pantalla.
   */
  function aplicarEstadoAtencion(abierto) {
    const shell = document.getElementById("app");
    if (!shell) return;
    shell.dataset.atencion = abierto ? "abierto" : "cerrado";
  }

  /* ---------- Pestaña activa ---------- */
  function paintTab(negocio, productos, profile, categorias = []) {
    if (tab === "menu") {
      root.innerHTML = menuHTML({ productos, categorias });
      wireMenu(negocio, productos, categorias);
      return;
    }

    if (tab === "pedidos") {
      root.innerHTML = pedidosHTML({
        pedidos: [],
        publicado: negocio.estado === "activo",
      });
      /* "Ir a publicar" cambia de pestaña sin doble click */
      root.querySelectorAll('[data-cm-tab="tienda"]').forEach((btn) => {
        on(btn, "click", () => {
          tab = "tienda";
          render();
        });
      });
      return;
    }

    if (tab === "ajustes") {
      root.innerHTML = ajustesHTML({
        negocio,
        nombreCuenta: profile?.nombre_completo || nombreCuenta,
        email,
      });
      wireAjustes(negocio);
      return;
    }

    /* Tienda (por defecto) */
    root.innerHTML = tiendaHTML({ negocio });
    wireTienda(negocio);
  }

  /* ---------- Cableado: Tienda ---------- */
  function wireTienda(negocio) {
    on(root.querySelector("[data-cm-publicar]"), "click", async (ev) => {
      const btn = ev.currentTarget;
      btn.setAttribute("disabled", "true");
      const { error } = await publicarNegocio(negocio.id);
      if (error) {
        showMsg(root, error);
        btn.removeAttribute("disabled");
        return;
      }
      render();
    });

    on(root.querySelector("[data-cm-editar-negocio]"), "click", () =>
      openFormNegocio(negocio)
    );

    /* Portada y logo: un solo input de archivo sirve para los dos. El
       botón pulsado dice cuál es el destino. */
    wireFotosNegocio(negocio);
  }

  /* Sube una foto del negocio (portada o logo): comprime en el teléfono,
     pide URL firmada, sube al bucket y guarda la URL en la base. La usan
     la pestaña Tienda y el formulario de "Editar datos". */
  async function subirFotoNegocio(negocio, tipo, file) {
    /* 1. Comprimir en el teléfono: 4 MB → ~250 KB */
    const { blob, error: errorCompresion, ancho, alto } = await comprimirImagen(file, tipo);
    if (errorCompresion || !blob) {
      return { error: errorCompresion || "No se pudo preparar la foto." };
    }

    /* El comerciante ve cuánto pesa de verdad: si son 3 MB, se entera
       al momento y no culpa a la app de la espera. */
    showMsg(root, `Subiendo foto (${pesoTexto(blob.size)})…`, "info");

    /* 2. Pedir URL firmada y subir */
    const ruta = rutaFoto({ tipo, duenoId: userId, extension: "webp" });
    const { url, error: errorSubida } = await subirFoto(blob, ruta);
    if (errorSubida || !url) {
      return { error: errorSubida || "No se pudo subir la foto." };
    }

    /* 3. Guardar la URL en la base */
    const { error: errorGuardado } = await guardarFotoNegocio(negocio.id, tipo, url);
    if (errorGuardado) return { error: errorGuardado };

    return { url, peso: blob.size, medidas: `${ancho}×${alto}` };
  }

  /* Una URL guardada en la base puede apuntar a un archivo que ya no
     existe. Sin esto se vería el icono de imagen rota del navegador,
     que parece un fallo de la app. Se sustituye por el recuadro
     punteado, que dice "falta la foto" con palabras. */
  function cuidarImagenesRotas(contenedor) {
    contenedor.querySelectorAll("img[data-cm-foto-fallback]").forEach((img) => {
      on(img, "error", () => {
        const caja = img.parentElement;
        if (!caja) return;
        const texto = img.dataset.cmFotoFallback || "";
        caja.classList.remove("has-image");
        caja.setAttribute("role", "img");
        caja.setAttribute("aria-label", texto);
        caja.innerHTML = `
          <span class="cm-photo__ico" aria-hidden="true">${ico.camera}</span>
          <span class="cm-photo__label">${escape(texto)}</span>`;
      });
    });
  }

  function wireFotosNegocio(negocio) {
    const input = root.querySelector("[data-cm-foto-input]");
    if (!input) return;

    cuidarImagenesRotas(root);

    let tipo = "portada";

    root.querySelectorAll("[data-cm-foto]").forEach((btn) => {
      on(btn, "click", () => {
        tipo = btn.dataset.cmFoto === "logo" ? "logo" : "portada";
        input.value = "";
        input.click();
      });
    });

    on(input, "change", async () => {
      const file = input.files?.[0];
      if (!file) return;

      tipo = tipo === "logo" ? "logo" : "portada";
      const boton = root.querySelector(`[data-cm-foto="${tipo}"]`);
      if (boton) boton.setAttribute("disabled", "true");
      showMsg(root, "", "info");

      try {
        const res = await subirFotoNegocio(negocio, tipo, file);
        if (res.error) {
          showMsg(root, res.error);
          return;
        }
        /* Se dice el peso y las medidas finales: así el comerciante
           comprueba que la foto quedó ligera sin ir a Cloudflare. */
        showMsg(root, `Foto lista: ${pesoTexto(res.peso)} · ${res.medidas} px`, "ok");
        render();
      } finally {
        if (boton) boton.removeAttribute("disabled");
        input.value = "";
      }
    });
  }

  /* Fotos dentro del formulario de "Editar datos": portada y logo se
     cambian con un toque y se guardan al instante, sin salir del
     formulario ni perder lo que ya se escribió. */
  function wireFotosFormulario(negocio, form) {
    const input = form.querySelector("[data-cm-form-foto-input]");
    if (!input) return;

    cuidarImagenesRotas(form);

    let tipo = "portada";

    form.querySelectorAll("[data-cm-form-foto]").forEach((btn) => {
      on(btn, "click", () => {
        tipo = btn.dataset.cmFormFoto === "logo" ? "logo" : "portada";
        input.value = "";
        input.click();
      });
    });

    on(input, "change", async () => {
      const file = input.files?.[0];
      if (!file) return;

      const boton = form.querySelector(`[data-cm-form-foto="${tipo}"]`);
      if (boton) boton.setAttribute("disabled", "true");
      showMsg(root, "", "info");

      try {
        const res = await subirFotoNegocio(negocio, tipo, file);
        if (res.error) {
          showMsg(root, res.error);
          return;
        }

        /* Vista previa al instante en la misma ranura */
        const caja = boton?.querySelector(".cm-photo");
        if (caja) {
          const etiqueta = tipo === "logo" ? content.tienda.logoLabel : content.tienda.coverLabel;
          caja.classList.add("has-image");
          caja.removeAttribute("role");
          caja.removeAttribute("aria-label");
          caja.innerHTML = `<img class="cm-photo__img" src="${escape(res.url)}" alt="${escape(etiqueta)}" />`;
        }

        showMsg(root, `Foto lista: ${pesoTexto(res.peso)} · ${res.medidas} px`, "ok");
      } finally {
        if (boton) boton.removeAttribute("disabled");
        input.value = "";
      }
    });
  }

  /* ---------- Cableado: Menú ---------- */
  function wireMenu(negocio, productos = [], categorias = []) {
    root.querySelectorAll("[data-cm-nuevo-producto]").forEach((btn) => {
      on(btn, "click", () => openFormProducto(negocio.id, null, categorias));
    });

    /* Editar: se busca el producto por id en la lista que ya está en memoria */
    root.querySelectorAll("[data-cm-edit]").forEach((btn) => {
      on(btn, "click", () => {
        const producto = productos.find((p) => p.id === btn.dataset.cmEdit);
        if (producto) openFormProducto(negocio.id, producto, categorias);
      });
    });

    /* ---------- Categorías: el dueño las crea y las nombra a su gusto ---------- */
    const formCat = root.querySelector("[data-cm-cat-form]");
    const inputCat = formCat?.querySelector('input[name="nombre"]');
    const btnCatSubmit = formCat?.querySelector("[data-cm-cat-submit]");
    const btnCatDel = formCat?.querySelector("[data-cm-cat-del]");
    let categoriaEditando = null; // id de la categoría en edición; null = nueva

    const abrirFormCat = (categoria = null) => {
      if (!formCat || !inputCat) return;
      categoriaEditando = categoria?.id || null;
      formCat.hidden = false;
      inputCat.value = categoria?.nombre || "";
      if (btnCatSubmit) {
        btnCatSubmit.textContent = "";
        btnCatSubmit.innerHTML = `<span>${escape(
          categoria ? content.menu.categorySaveEdit : content.menu.categorySave
        )}</span>`;
      }
      if (btnCatDel) {
        btnCatDel.hidden = !categoria;
        btnCatDel.classList.remove("is-armed");
        btnCatDel.innerHTML = `<span>${escape(content.menu.categoryDelete)}</span>`;
      }
      showMsg(root, "", "info");
      inputCat.focus();
      inputCat.select?.();
    };

    const cerrarFormCat = () => {
      if (!formCat) return;
      formCat.hidden = true;
      categoriaEditando = null;
      if (inputCat) inputCat.value = "";
    };

    on(root.querySelector("[data-cm-nueva-categoria]"), "click", () => abrirFormCat(null));

    root.querySelectorAll("[data-cm-cat-edit]").forEach((btn) => {
      on(btn, "click", () => {
        const cat = categorias.find((c) => c.id === btn.dataset.cmCatEdit);
        abrirFormCat(cat || null);
      });
    });

    on(formCat?.querySelector("[data-cm-cat-cancel]"), "click", cerrarFormCat);

    on(formCat, "submit", async (ev) => {
      ev.preventDefault();
      const nombre = String(inputCat?.value || "").trim();
      if (nombre.length < 2) {
        showMsg(root, "Escribe un nombre de 2 a 40 letras.");
        inputCat?.focus();
        return;
      }
      btnCatSubmit?.setAttribute("disabled", "true");
      const { error } = categoriaEditando
        ? await renombrarCategoria(categoriaEditando, nombre)
        : await crearCategoria(negocio.id, nombre);
      if (error) {
        showMsg(root, error);
        btnCatSubmit?.removeAttribute("disabled");
        return;
      }
      await render();
    });

    /* Eliminar categoría: dos toques. Los productos pasan a "Sin categoría". */
    let armadaBaja = false;
    let timerBajaCat = null;
    on(btnCatDel, "click", async () => {
      if (!categoriaEditando) return;
      if (!armadaBaja) {
        armadaBaja = true;
        btnCatDel.classList.add("is-armed");
        btnCatDel.innerHTML = `<span>${escape(content.menu.categoryDeleteArm)}</span>`;
        clearTimeout(timerBajaCat);
        timerBajaCat = setTimeout(() => {
          armadaBaja = false;
          btnCatDel.classList.remove("is-armed");
          btnCatDel.innerHTML = `<span>${escape(content.menu.categoryDelete)}</span>`;
        }, 3000);
        return;
      }
      clearTimeout(timerBajaCat);
      btnCatDel.setAttribute("disabled", "true");
      const { error } = await borrarCategoria(categoriaEditando);
      if (error) {
        showMsg(root, error);
        btnCatDel.removeAttribute("disabled");
        return;
      }
      await render();
    });

    root.querySelectorAll("[data-cm-toggle]").forEach((btn) => {
      on(btn, "click", async () => {
        const actual = btn.dataset.disponible === "1";
        const { error } = await alternarDisponible(btn.dataset.cmToggle, !actual);
        if (error) {
          showMsg(root, error);
          return;
        }
        render();
      });
    });

    root.querySelectorAll("[data-cm-del]").forEach((btn) => {
      on(btn, "click", async () => {
        const { error } = await borrarProducto(btn.dataset.cmDel);
        if (error) {
          showMsg(root, error);
          return;
        }
        render();
      });
    });
  }

  /* ---------- Cableado: Ajustes ---------- */
  function wireAjustes(negocio) {
    /* Cerrar sesión: dos toques, 3 s para confirmar */
    let armed = false;
    let timer = null;
    const btn = root.querySelector("[data-cm-signout]");
    const label = root.querySelector("[data-cm-signout-label]");

    on(btn, "click", async () => {
      if (!armed) {
        armed = true;
        btn.classList.add("is-armed");
        if (label) label.textContent = content.signOutArm;
        clearTimeout(timer);
        timer = setTimeout(() => {
          armed = false;
          btn.classList.remove("is-armed");
          if (label) label.textContent = content.signOut;
        }, 3000);
        return;
      }
      clearTimeout(timer);
      await signOut();
      onSignedOut?.();
    });

    root.querySelectorAll("[data-cm-editar-negocio]").forEach((row) => {
      on(row, "click", () => openFormNegocio(negocio));
    });

    /* Volver a publicar (solo aparece si el negocio no está visible) */
    on(root.querySelector("[data-cm-publicar]"), "click", async (ev) => {
      const btn = ev.currentTarget;
      btn.setAttribute("disabled", "true");
      const { error } = await publicarNegocio(negocio.id);
      if (error) {
        showMsg(root, error);
        btn.removeAttribute("disabled");
        return;
      }
      await render();
      showMsg(root, content.publishDone, "ok");
    });

    /* Eliminar el negocio: dos toques, 3 s para confirmar (igual que salir).
       Es una baja reversible: pasa a 'suspendido' y no se borra nada. */
    let armadoBaja = false;
    let timerBaja = null;
    const baja = root.querySelector("[data-cm-eliminar-negocio]");
    const bajaLabel = root.querySelector("[data-cm-eliminar-label]");

    on(baja, "click", async () => {
      if (!armadoBaja) {
        armadoBaja = true;
        baja.classList.add("is-armed");
        if (bajaLabel) bajaLabel.textContent = content.ajustes.deleteArm;
        clearTimeout(timerBaja);
        timerBaja = setTimeout(() => {
          armadoBaja = false;
          baja.classList.remove("is-armed");
          if (bajaLabel) bajaLabel.textContent = content.ajustes.deleteCta;
        }, 3000);
        return;
      }

      clearTimeout(timerBaja);
      baja.setAttribute("disabled", "true");
      const { error } = await eliminarNegocio(negocio.id);
      if (error) {
        showMsg(root, `${content.ajustes.deleteError} ${error}`);
        baja.removeAttribute("disabled");
        armadoBaja = false;
        baja.classList.remove("is-armed");
        if (bajaLabel) bajaLabel.textContent = content.ajustes.deleteCta;
        return;
      }

      await render();
      showMsg(root, content.ajustes.deleteDone, "ok");
    });
  }

  /* ---------- Formulario: negocio ---------- */
  function openFormNegocio(negocio) {
    reset();
    if (topbar) topbar.hidden = true;

    root.innerHTML = negocioFormHTML({ negocio });
    const form = root.querySelector("[data-cm-form-negocio]");

    /* Al editar, portada y logo se pueden cambiar aquí mismo. */
    if (negocio) wireFotosFormulario(negocio, form);

    on(root.querySelector("[data-cm-cancelar]"), "click", () => {
      tab = "tienda";
      render();
    });

    on(form, "submit", async (ev) => {
      ev.preventDefault();
      const btn = form.querySelector('button[type="submit"]');
      btn.setAttribute("disabled", "true");

      const datos = Object.fromEntries(new FormData(form).entries());

      if (!String(datos.nombre || "").trim()) {
        showMsg(root, content.errorRequiredName);
        btn.removeAttribute("disabled");
        return;
      }
      if (!String(datos.categoria || "").trim()) {
        showMsg(root, content.errorRequiredCategory);
        btn.removeAttribute("disabled");
        return;
      }

      const { error } = negocio
        ? await actualizarNegocio(negocio.id, datos)
        : await crearNegocio(userId, datos);

      if (error) {
        showMsg(root, error);
        btn.removeAttribute("disabled");
        return;
      }

      tab = "tienda";
      render();
    });
  }

  /* ---------- Formulario: producto ---------- */
  function openFormProducto(negocioId, producto = null, categorias = []) {
    reset();
    if (topbar) topbar.hidden = true;

    root.innerHTML = productoFormHTML({ producto, categorias });
    const form = root.querySelector("[data-cm-form-producto]");

    /* La foto se elige antes de guardar pero se sube al enviar: así el
       producto necesita id para saber su carpeta, y si se cancela el
       formulario no queda un archivo suelto en el bucket. */
    let fotoElegida = null;
    const botonFoto = root.querySelector("[data-cm-prod-foto]");
    const inputFoto = root.querySelector("[data-cm-prod-foto-input]");

    if (botonFoto && inputFoto) {
      on(botonFoto, "click", () => {
        inputFoto.value = "";
        inputFoto.click();
      });

      on(inputFoto, "change", () => {
        const file = inputFoto.files?.[0];
        if (!file) return;
        fotoElegida = file;

        /* Vista previa local: se ve al instante sin subir nada todavía. */
        const url = URL.createObjectURL(file);
        botonFoto.innerHTML = `<div class="cm-photo cm-photo--square has-image">
            <img class="cm-photo__img" src="${url}" alt="${escape(content.menu.photoLabel)}" />
          </div>`;
      });
    }

    on(root.querySelector("[data-cm-cancelar]"), "click", () => {
      tab = "menu";
      render();
    });

    on(form, "submit", async (ev) => {
      ev.preventDefault();
      const btn = form.querySelector('button[type="submit"]');
      btn.setAttribute("disabled", "true");

      const datos = Object.fromEntries(new FormData(form).entries());
      const { producto: guardado, error } = producto
        ? await actualizarProducto(producto.id, datos)
        : await crearProducto(negocioId, datos);

      if (error || !guardado) {
        showMsg(root, error || "No se pudo guardar el producto.");
        btn.removeAttribute("disabled");
        return;
      }

      /* Foto del producto: solo si se eligió una en esta sesión. */
      if (fotoElegida) {
        /* Se comprime ANTES de decir "subiendo": así el peso que se
           muestra es el real (250 KB) y no el del archivo del celular
           (4 MB), que asustaba sin motivo. */
        const { blob, error: errorCompresion, ancho, alto } = await comprimirImagen(fotoElegida, "producto");
        if (errorCompresion || !blob) {
          /* El producto ya está guardado: no se pierde nada, solo la foto. */
          showMsg(root, errorCompresion || "No se pudo preparar la foto.");
          render();
          return;
        }

        showMsg(root, `Subiendo foto (${pesoTexto(blob.size)} · ${ancho}×${alto} px)…`, "info");
        {
          const ruta = rutaFoto({
            tipo: "producto",
            negocioId,
            productoId: guardado.id,
            extension: "webp",
          });
          const { url, error: errorSubida } = await subirFoto(blob, ruta);
          if (!errorSubida && url) await guardarFotoProducto(guardado.id, url);
          /* Si la subida falla, el producto ya está guardado: no se pierde
             nada, solo la foto. Se avisa y se puede reintentar al editar. */
          if (errorSubida) showMsg(root, errorSubida);
        }
      }

      tab = "menu";
      render();
    });
  }

  await render();

  /* Al desmontar el panel no debe quedar NADA del menú en el DOM */
  return () => {
    reset();
    desmontarMenu();
  };
}

/** Mensaje de estado dentro de un formulario o del panel */
export function showMsg(root, texto, tone = "error") {
  const node = root.querySelector("[data-cm-msg]");
  if (!node) return;
  node.textContent = texto || "";
  node.dataset.tone = tone;
  node.hidden = !texto;
}
