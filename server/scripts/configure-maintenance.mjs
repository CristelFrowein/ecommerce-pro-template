import process from "node:process"
import { readFile, writeFile } from "node:fs/promises"

const scheduleByProfile = { demo: "0 3 * * *", cliente: "*/5 * * * *" }
const profile = process.argv[2]
if (!Object.hasOwn(scheduleByProfile, profile)) {
  console.error("Uso: npm run configure:maintenance -- demo|cliente")
  process.exit(1)
}

const file = new URL("../vercel.json", import.meta.url)
const config = JSON.parse(await readFile(file, "utf8"))
const maintenance = config.crons?.find(cron => cron.path === "/api/maintenance")
if (!maintenance) throw new Error("No se encontró el cron de mantenimiento en vercel.json.")

const schedule = scheduleByProfile[profile]
if (maintenance.schedule !== schedule) {
  maintenance.schedule = schedule
  await writeFile(file, JSON.stringify(config, null, 2) + "\n")
}
console.log(profile === "cliente"
  ? "Perfil cliente. Mantenimiento cada cinco minutos. Requiere Vercel Pro o Enterprise."
  : "Perfil demo. Mantenimiento diario compatible con Vercel Hobby.")
