"use strict";

(() => {
  const endpoint = "/api/subscribers";
  const genericError = "Не удалось выполнить запрос. Попробуйте ещё раз";
  const emptyNameError = "Имя не должно быть пустым";
  const form = document.querySelector("#subscription-form");
  const nameInput = document.querySelector("#subscriber-name");
  const submitButton = document.querySelector("#subscribe-button");
  const buttonLabel = submitButton.querySelector(".button-label");
  const list = document.querySelector("#subscribers-list");
  const count = document.querySelector("#subscriber-count");
  const emptyState = document.querySelector("#empty-state");
  const listLoading = document.querySelector("#list-loading");
  const listErrorState = document.querySelector("#list-error-state");
  const listError = document.querySelector("#list-error");
  const retryButton = document.querySelector("#retry-button");
  const formError = document.querySelector("#form-error");
  const statusMessage = document.querySelector("#status-message");
  let busy = false;
  let hasLoaded = false;

  class RequestError extends Error {
    constructor(message, fieldError = false) {
      super(message);
      this.fieldError = fieldError;
    }
  }

  // Match Python str.strip whitespace; JavaScript trim also removes U+FEFF.
  function isBlank(value) {
    return /^[\u0009-\u000D\u001C-\u0020\u0085\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]*$/u.test(value);
  }

  function setBusy(operation) {
    busy = operation !== null;
    form.setAttribute("aria-busy", String(busy));
    nameInput.disabled = busy;
    submitButton.disabled = busy;
    retryButton.disabled = busy;
    buttonLabel.textContent = operation === "post" ? "Подписываем…" : "Подписаться";
    list.setAttribute("aria-busy", String(operation === "get"));
  }

  function clearFormFeedback() {
    formError.hidden = true;
    formError.textContent = "";
    statusMessage.hidden = true;
    statusMessage.textContent = "";
    nameInput.setAttribute("aria-invalid", "false");
  }

  function showFormError(message, fieldError = false) {
    formError.textContent = message;
    formError.hidden = false;
    nameInput.setAttribute("aria-invalid", String(fieldError));
  }

  function isObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  async function requestSubscribers(method = "GET", name) {
    const options = { method, cache: "no-store", headers: { Accept: "application/json" } };
    if (method === "POST") {
      options.headers["Content-Type"] = "application/json";
      options.body = JSON.stringify({ name });
    }
    let response;
    let payload;
    try {
      response = await fetch(endpoint, options);
      payload = await response.json();
    } catch {
      throw new RequestError(genericError);
    }

    if (!response.ok) {
      const validError = isObject(payload) && isObject(payload.error)
        && typeof payload.error.code === "string"
        && typeof payload.error.message === "string"
        && payload.error.message.length > 0;
      if (response.status >= 400 && response.status < 500 && validError) {
        const fieldError = ["empty_name", "invalid_name"].includes(payload.error.code);
        throw new RequestError(payload.error.message, fieldError);
      }
      throw new RequestError(genericError);
    }

    const validList = isObject(payload) && Array.isArray(payload.subscribers)
      && payload.subscribers.every((item) => typeof item === "string");
    if (!validList || (method === "POST" && payload.subscribed !== true)) {
      throw new RequestError(genericError);
    }
    return payload.subscribers;
  }

  function svgElement(name, attributes) {
    const element = document.createElementNS("http://www.w3.org/2000/svg", name);
    for (const [key, value] of Object.entries(attributes)) {
      element.setAttribute(key, value);
    }
    return element;
  }

  function renderSubscribers(subscribers) {
    const fragment = document.createDocumentFragment();
    for (const subscriber of subscribers) {
      const item = document.createElement("li");
      item.className = "subscriber-row";
      const avatar = document.createElement("span");
      avatar.className = "subscriber-avatar";
      avatar.setAttribute("aria-hidden", "true");
      const person = svgElement("svg", { width: "20", height: "20", viewBox: "0 0 24 24", fill: "none" });
      person.append(
        svgElement("circle", { cx: "12", cy: "8", r: "3.3", stroke: "currentColor", "stroke-width": "1.5" }),
        svgElement("path", { d: "M5.5 20v-1a6.5 6.5 0 0 1 13 0v1", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round" }),
      );
      avatar.append(person);
      const text = document.createElement("span");
      text.className = "subscriber-name";
      text.textContent = subscriber;
      const check = svgElement("svg", { class: "subscriber-check", width: "17", height: "17", viewBox: "0 0 20 20", fill: "none", "aria-hidden": "true" });
      check.append(svgElement("path", { d: "m5 10 3 3 7-7", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round" }));
      item.append(avatar, text, check);
      fragment.append(item);
    }
    list.replaceChildren(fragment);
    count.textContent = String(subscribers.length);
    count.setAttribute("aria-label", `Число подписчиков: ${subscribers.length}`);
    emptyState.hidden = subscribers.length !== 0;
    hasLoaded = true;
  }

  async function loadSubscribers() {
    if (busy) return;
    setBusy("get");
    listLoading.hidden = false;
    listErrorState.hidden = true;
    if (!hasLoaded) emptyState.hidden = true;
    try {
      renderSubscribers(await requestSubscribers());
    } catch (error) {
      listError.textContent = error instanceof RequestError ? error.message : genericError;
      listErrorState.hidden = false;
    } finally {
      listLoading.hidden = true;
      setBusy(null);
    }
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy) return;
    clearFormFeedback();
    const name = nameInput.value;
    if (isBlank(name)) {
      showFormError(emptyNameError, true);
      nameInput.focus();
      return;
    }

    setBusy("post");
    let succeeded = false;
    try {
      renderSubscribers(await requestSubscribers("POST", name));
      listErrorState.hidden = true;
      statusMessage.textContent = "Подписка оформлена";
      statusMessage.hidden = false;
      nameInput.value = "";
      succeeded = true;
    } catch (error) {
      showFormError(
        error instanceof RequestError ? error.message : genericError,
        error instanceof RequestError && error.fieldError,
      );
    } finally {
      setBusy(null);
      if (succeeded) nameInput.focus();
    }
  });

  nameInput.addEventListener("input", clearFormFeedback);
  retryButton.addEventListener("click", loadSubscribers);
  loadSubscribers();
})();
