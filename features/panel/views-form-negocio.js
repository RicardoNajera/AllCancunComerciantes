/**
 * All Cancún Comercios — Formularios
 * Alta y edición de negocio; alta de producto.
 */

import { escape } from "../shared/escape.js";
import { content, ico, CATEGORIAS } from "./content.js";
import { photoSlot } from "./bits.js";
import { subidaConfigurada } from "../shared/fotos.js";

/* ==========================================================================
   Formulario: alta / edición de negocio
   ========================================================================== */

export function negocioFormHTML({ negocio = null } = {}) {
  const esEdicion = Boolean(negocio);
  const v = (campo) => (negocio ? escape(negocio[campo] || "") : "");

  /* Fotos dentro de "Editar datos": portada y logo se cambian aquí mismo,
     con un toque, sin salir del formulario. Se guardan al instante. */
  const puedeSubir = subidaConfigurada();
  const portada = String(negocio?.foto_url || "").trim();
  const logo = String(negocio?.logo_url || "").trim();

  const fotos = esEdicion
    ? `
      <section class="cm-form__fotos" aria-label="Fotos de tu negocio">
        <p class="cm-form__fotos-title">Fotos de tu negocio</p>
        <div class="cm-form__fotos-line">
          <button type="button" class="cm-photo-btn cm-form__foto-portada"
            data-cm-form-foto="portada" ${puedeSubir ? "" : "disabled"}
            aria-label="Cambiar ${escape(content.tienda.coverLabel)}">
            ${photoSlot({
              label: content.tienda.coverLabel,
              hint: content.tienda.coverAction,
              variant: "cover",
              hasImage: Boolean(portada),
              src: portada,
            })}
          </button>
          <button type="button" class="cm-photo-btn cm-photo-btn--logo cm-form__foto-logo"
            data-cm-form-foto="logo" ${puedeSubir ? "" : "disabled"}
            aria-label="Cambiar ${escape(content.tienda.logoLabel)}">
            ${photoSlot({
              label: content.tienda.logoLabel,
              variant: "logo",
              hasImage: Boolean(logo),
              src: logo,
            })}
          </button>
        </div>
        <p class="cm-field__hint">Toca una foto para cambiarla: se guarda al instante.</p>
        <input type="file" accept="image/*" data-cm-form-foto-input hidden />
      </section>`
    : "";

  return `
    <form class="cm-form" data-cm-form-negocio novalidate>
      <div class="cm-form__head">
        <button type="button" class="cm-form__back" data-cm-cancelar
          aria-label="${escape(content.back)}">${ico.arrowLeft}</button>
        <h2 class="cm-form__title">${escape(
          esEdicion ? content.tienda.editCta : content.formTitle
        )}</h2>
      </div>

      ${fotos}

      <label class="cm-field">
        <span class="cm-field__label">${escape(content.fields.nombre.label)}</span>
        <input class="cm-input" name="nombre" type="text" required maxlength="80"
          value="${v("nombre")}"
          placeholder="${escape(content.fields.nombre.placeholder)}"
          autocomplete="organization" />
        <span class="cm-field__hint">${escape(content.fields.nombre.hint)}</span>
      </label>

      <label class="cm-field">
        <span class="cm-field__label">${escape(
          content.fields.categoria.label
        )}</span>
        <select class="cm-input" name="categoria" required>
          <option value="">${escape(content.fields.categoria.placeholder)}</option>
          ${CATEGORIAS.map(
            (c) =>
              `<option value="${escape(c.id)}"${
                negocio && negocio.categoria === c.id ? " selected" : ""
              }>${escape(c.label)}</option>`
          ).join("")}
        </select>
        <span class="cm-field__hint">${escape(
          content.fields.categoria.hint
        )}</span>
      </label>

      <label class="cm-field">
        <span class="cm-field__label">${escape(content.fields.colonia.label)}</span>
        <input class="cm-input" name="colonia" type="text" maxlength="60"
          value="${v("colonia")}"
          placeholder="${escape(content.fields.colonia.placeholder)}" />
        <span class="cm-field__hint">${escape(content.fields.colonia.hint)}</span>
      </label>

      <label class="cm-field">
        <span class="cm-field__label">${escape(
          content.fields.whatsapp.label
        )}</span>
        <input class="cm-input" name="whatsapp" type="tel" inputmode="numeric"
          maxlength="10" value="${v("whatsapp")}"
          placeholder="${escape(content.fields.whatsapp.placeholder)}" />
        <span class="cm-field__hint">${escape(
          content.fields.whatsapp.hint
        )}</span>
      </label>

      <label class="cm-field">
        <span class="cm-field__label">${escape(
          content.fields.descripcion.label
        )}</span>
        <textarea class="cm-input cm-input--area" name="descripcion" rows="3"
          maxlength="280"
          placeholder="${escape(content.fields.descripcion.placeholder)}">${v(
            "descripcion"
          )}</textarea>
        <span class="cm-field__hint">${escape(
          content.fields.descripcion.hint
        )}</span>
      </label>

      <p class="cm-msg" data-cm-msg role="alert" hidden></p>

      <button type="submit" class="cm-btn">
        <span>${escape(esEdicion ? content.save : content.formSave)}</span>
      </button>
    </form>`;
}
