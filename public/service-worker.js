self.addEventListener("push", (event) => {
    let datos = {};

    try {
        datos = event.data ? event.data.json() : {};
    } catch (error) {
        datos = {
            title: "Monitor Hidropónico",
            body: event.data ? event.data.text() : "Nueva alerta"
        };
    }

    const title = datos.title || "Monitor Hidropónico";
    const options = {
        body: datos.body || "Nueva alerta del sistema",
        tag: datos.tag || "hidroponia-alerta",
        renotify: true,
        data: {
            url: "/"
        }
    };

    event.waitUntil(
        self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientes) => {
            const monitorVisible = clientes.some((cliente) => cliente.visibilityState === "visible");
            if (!monitorVisible) {
                return self.registration.showNotification(title, options);
            }
            return undefined;
        })
    );
});

self.addEventListener("notificationclick", (event) => {
    event.notification.close();
    const url = new URL(event.notification.data?.url || "/", self.location.origin).href;

    event.waitUntil(
        self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientes) => {
            const clienteExistente = clientes.find((cliente) => new URL(cliente.url).origin === self.location.origin);
            if (clienteExistente) {
                return clienteExistente.focus();
            }
            return self.clients.openWindow(url);
        })
    );
});
