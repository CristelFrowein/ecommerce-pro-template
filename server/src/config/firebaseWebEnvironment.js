const requiredWebVariables = [
  "VITE_FIREBASE_PROJECT_ID",
  "VITE_FIREBASE_API_KEY",
  "VITE_FIREBASE_AUTH_DOMAIN",
  "VITE_FIREBASE_APP_ID"
]

export function missingFirebaseWebVariables(env) {
  return requiredWebVariables.filter(key => !env[key]?.trim())
}
