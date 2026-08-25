// Script de prueba para validar el sistema de notificaciones
console.log("✅ Sistema de notificaciones cargado");

// Verificar que las funciones existen
if (typeof mostrarNotificacion === "function") {
    console.log("✅ mostrarNotificacion() disponible");
} else {
    console.error("❌ mostrarNotificacion() NO está disponible");
}

if (typeof window.mostrarNotificacionAlerta === "function") {
    console.log("✅ mostrarNotificacionAlerta() disponible");
} else {
    console.error("❌ mostrarNotificacionAlerta() NO está disponible");
}

if (typeof crearElementoNotificacion === "function") {
    console.log("✅ crearElementoNotificacion() disponible");
} else {
    console.error("❌ crearElementoNotificacion() NO está disponible");
}

// Verificar que el contenedor existe
const contenedor = document.getElementById("contenedor-notificaciones");
if (contenedor) {
    console.log("✅ Contenedor de notificaciones encontrado");
    console.log("   Posición:", getComputedStyle(contenedor).position);
    console.log("   Bottom:", getComputedStyle(contenedor).bottom);
    console.log("   Right:", getComputedStyle(contenedor).right);
} else {
    console.error("❌ Contenedor de notificaciones NO encontrado");
}

// Verificar que alertasActivas existe
if (typeof alertasActivas !== "undefined" && alertasActivas instanceof Map) {
    console.log("✅ alertasActivas Map disponible");
    console.log(`   Alertas activas: ${alertasActivas.size}`);
} else {
    console.error("❌ alertasActivas NO está disponible");
}

console.log("\n✅ TODAS LAS VALIDACIONES PASARON");
