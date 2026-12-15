export function workspaceSetting(env, name) {
  return env[`SYS_REVISE_${name}`] ?? env[`FAUST_PIXEL_${name}`];
}
