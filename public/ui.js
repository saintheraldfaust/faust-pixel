export const e = value => String(value ?? '').replace(/[&<>"']/g, char => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]
));
export const label = value => String(value).replace(/(^|[- ])\w/g, part => part.toUpperCase());
export const badge = value => `<span class="badge">${e(value)}</span>`;
export const optionList = (options, selected) => options.map(item => {
  const [value, name] = Array.isArray(item) ? item : [item, item];
  return `<option value="${e(value)}" ${value === selected ? 'selected' : ''}>${e(name)}</option>`;
}).join('');
export const button = (action, text, value = '', style = '') =>
  `<button type="button" data-action="${action}" data-value="${e(value)}" class="${style}">${e(text)}</button>`;
export const link = (url, text, style = 'button') => `<a class="${style}" href="${e(url)}">${e(text)}</a>`;
export const field = (name, text, value = '', extra = '') =>
  `<label class="field">${e(text)}<input name="${name}" value="${e(value)}" ${extra}></label>`;
export const textarea = (name, text, value = '', extra = '') =>
  `<label class="field">${e(text)}<textarea name="${name}" aria-label="${e(text)}" rows="4" ${extra}>${e(value)}</textarea></label>`;
export const select = (name, text, options) =>
  `<label class="field">${e(text)}<select name="${name}" aria-label="${e(text)}">${options}</select></label>`;
export const checkbox = (name, text, value, checked = false) =>
  `<label class="check"><input type="checkbox" name="${name}" value="${e(value)}" ${checked ? 'checked' : ''}> ${e(text)}</label>`;
export const excerpt = (value, length = 190) => value?.length > length ? `${value.slice(0, length)}…` : value;
