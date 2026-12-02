// ==========================================
// GRÁFICO MULTI-SENSOR
// ==========================================

const series = {
    ph: [],
    ec: [],
    tempAgua: [],
    tempAmbiente: [],
    nivel: []
};

const metricConfig = {
    ph: {
        label: "pH",
        unidad: "sin unidad",
        borderColor: "#00ff99",
        backgroundColor: "rgba(0,255,153,0.15)",
        min: 0,
        max: 14,
        rango: { min: 5.5, max: 6.5 },
        badge: "#00ff99",
        decimales: 2
    },
    ec: {
        label: "EC",
        unidad: "mS/cm",
        borderColor: "#38bdf8",
        backgroundColor: "rgba(56,189,248,0.15)",
        min: 0,
        max: 5,
        rango: { min: 1.5, max: 2.2 },
        badge: "#38bdf8",
        decimales: 2
    },
    tempAgua: {
        label: "Temp. Agua",
        unidad: "°C",
        borderColor: "#f59e0b",
        backgroundColor: "rgba(245,158,11,0.15)",
        min: 0,
        max: 40,
        rango: null,
        badge: "#f59e0b",
        decimales: 1
    },
    tempAmbiente: {
        label: "Temp. Ambiente",
        unidad: "°C",
        borderColor: "#a855f7",
        backgroundColor: "rgba(168,85,247,0.15)",
        min: 0,
        max: 40,
        rango: { min: 18, max: 28 },
        badge: "#a855f7",
        decimales: 1
    },
    nivel: {
        label: "Nivel Agua",
        unidad: "%",
        borderColor: "#22c55e",
        backgroundColor: "rgba(34,197,94,0.15)",
        min: 0,
        max: 100,
        rango: { min: (1500 / 4095) * 100, max: 100 },
        badge: "#22c55e",
        decimales: 0
    }
};

const metricKeys = Object.keys(metricConfig);
const periodoMaximo = 24 * 60 * 60 * 1000;
const maxPuntosGrafico = 600;
const intervaloRenderGrafico = 5000;
let periodoActual = 60 * 60 * 1000;
let ultimoRenderGrafico = 0;

const canvas = document.getElementById("grafico");
const ctx = canvas.getContext("2d");
const chartName = document.getElementById("chartName");
const chartBadge = document.getElementById("chartBadge");
const chartMetric = document.getElementById("chartMetric");
const chartPeriod = document.getElementById("chartPeriod");
const chartLatest = document.getElementById("chartLatest");
const chartMinimum = document.getElementById("chartMinimum");
const chartMaximum = document.getElementById("chartMaximum");
const chartAverage = document.getElementById("chartAverage");
const chartReference = document.getElementById("chartReference");

const rangoReferenciaPlugin = {
    id: "rangoReferencia",
    beforeDatasetsDraw(chartInstance) {
        const range = chartInstance.$rangoReferencia;
        const area = chartInstance.chartArea;
        const yScale = chartInstance.scales.y;
        if (!range || !area || !yScale) {
            return;
        }

        const yTop = yScale.getPixelForValue(range.max);
        const yBottom = yScale.getPixelForValue(range.min);
        const { ctx: drawingContext } = chartInstance;
        drawingContext.save();
        drawingContext.beginPath();
        drawingContext.rect(area.left, area.top, area.right - area.left, area.bottom - area.top);
        drawingContext.clip();
        drawingContext.fillStyle = "rgba(74,222,128,0.10)";
        drawingContext.fillRect(area.left, yTop, area.right - area.left, yBottom - yTop);
        drawingContext.strokeStyle = "rgba(74,222,128,0.65)";
        drawingContext.lineWidth = 1;
        drawingContext.setLineDash([5, 4]);
        [yTop, yBottom].forEach((y) => {
            drawingContext.beginPath();
            drawingContext.moveTo(area.left, y);
            drawingContext.lineTo(area.right, y);
            drawingContext.stroke();
        });
        drawingContext.restore();
    }
};

const chart = new Chart(ctx, {
    type: "line",
    data: {
        labels: [],
        datasets: [{
            label: metricConfig.ph.label,
            data: [],
            borderColor: metricConfig.ph.borderColor,
            backgroundColor: metricConfig.ph.backgroundColor,
            borderWidth: 2,
            fill: true,
            tension: 0.25,
            pointRadius: 0,
            pointHoverRadius: 4,
            spanGaps: false
        }]
    },
    options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: {
            intersect: false,
            mode: "index"
        },
        scales: {
            x: {
                ticks: {
                    color: "#cccccc",
                    maxRotation: 0,
                    autoSkip: true,
                    callback(value) {
                        return chart.data.labels[value] || "";
                    }
                },
                grid: {
                    color: "rgba(255,255,255,0.05)"
                }
            },
            y: {
                min: metricConfig.ph.min,
                max: metricConfig.ph.max,
                title: {
                    display: true,
                    text: `${metricConfig.ph.label} (${metricConfig.ph.unidad})`,
                    color: "#cccccc"
                },
                ticks: {
                    color: "#cccccc"
                },
                grid: {
                    color: "rgba(255,255,255,0.08)"
                }
            }
        },
        plugins: {
            legend: {
                display: false
            },
            tooltip: {
                callbacks: {
                    label(context) {
                        const config = metricConfig[chartMetric.value];
                        return `${config.label}: ${formatearValorGrafico(context.parsed.y, config)}`;
                    }
                }
            }
        }
    },
    plugins: [rangoReferenciaPlugin]
});

function convertirLectura(valor) {
    if (valor === null || valor === undefined || valor === "") {
        return null;
    }
    const numero = Number(valor);
    return Number.isFinite(numero) ? numero : null;
}

function formatearValorGrafico(valor, config) {
    if (!Number.isFinite(valor)) {
        return "--";
    }
    const numero = valor.toFixed(config.decimales);
    return config.unidad === "sin unidad" ? numero : `${numero} ${config.unidad}`;
}

function formatearHora(timestamp) {
    const opciones = periodoActual === periodoMaximo
        ? { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }
        : { hour: "2-digit", minute: "2-digit", second: "2-digit" };
    return new Date(timestamp).toLocaleString("es-ES", opciones);
}

function seleccionarPuntosGrafico(puntos) {
    if (puntos.length <= maxPuntosGrafico) {
        return puntos;
    }

    const puntosPorBloque = maxPuntosGrafico / 5;
    const tamanoBloque = Math.ceil(puntos.length / puntosPorBloque);
    const seleccionados = [];

    for (let inicio = 0; inicio < puntos.length; inicio += tamanoBloque) {
        const fin = Math.min(inicio + tamanoBloque, puntos.length);
        let minimo = inicio;
        let maximo = inicio;
        let nulo = -1;

        for (let indice = inicio; indice < fin; indice += 1) {
            const valor = puntos[indice].valor;
            if (valor === null && nulo === -1) {
                nulo = indice;
            } else if (valor !== null) {
                if (puntos[minimo].valor === null || valor < puntos[minimo].valor) {
                    minimo = indice;
                }
                if (puntos[maximo].valor === null || valor > puntos[maximo].valor) {
                    maximo = indice;
                }
            }
        }

        const indices = new Set([inicio, fin - 1, minimo, maximo]);
        if (nulo !== -1) {
            indices.add(nulo);
        }
        [...indices]
            .sort((a, b) => a - b)
            .forEach((indice) => seleccionados.push(puntos[indice]));
    }

    return seleccionados;
}

function actualizarResumen(puntos, config) {
    const validos = puntos
        .map((punto) => punto.valor)
        .filter((valor) => valor !== null && Number.isFinite(valor));

    if (validos.length === 0) {
        chartLatest.textContent = "--";
        chartMinimum.textContent = "--";
        chartMaximum.textContent = "--";
        chartAverage.textContent = "--";
        return;
    }

    const resumen = validos.reduce((resultado, valor) => ({
        suma: resultado.suma + valor,
        minimo: Math.min(resultado.minimo, valor),
        maximo: Math.max(resultado.maximo, valor)
    }), {
        suma: 0,
        minimo: Number.POSITIVE_INFINITY,
        maximo: Number.NEGATIVE_INFINITY
    });
    const promedio = resumen.suma / validos.length;
    chartLatest.textContent = formatearValorGrafico(validos[validos.length - 1], config);
    chartMinimum.textContent = formatearValorGrafico(resumen.minimo, config);
    chartMaximum.textContent = formatearValorGrafico(resumen.maximo, config);
    chartAverage.textContent = formatearValorGrafico(promedio, config);
}

function actualizarTituloGrafico(config) {
    chartName.textContent = config.label;
    chartBadge.style.backgroundColor = config.badge;
    chartReference.textContent = config.rango
        ? `Referencia según alertas configuradas: ${formatearValorGrafico(config.rango.min, config)}–${formatearValorGrafico(config.rango.max, config)}.`
        : "";
}

function cambiarGrafico(tipo) {
    const config = metricConfig[tipo];
    if (!config) {
        return;
    }

    chartMetric.value = tipo;
    chart.data.datasets[0].label = config.label;
    chart.data.datasets[0].borderColor = config.borderColor;
    chart.data.datasets[0].backgroundColor = config.backgroundColor;
    chart.options.scales.y.min = config.min;
    chart.options.scales.y.max = config.max;
    chart.options.scales.y.title.text = `${config.label} (${config.unidad})`;
    chart.$rangoReferencia = config.rango;
    actualizarTituloGrafico(config);
    renderizarGrafico();
}

function renderizarGrafico() {
    const config = metricConfig[chartMetric.value];
    const ahora = Date.now();
    const inicioPeriodo = ahora - periodoActual;
    const puntos = series[chartMetric.value]
        .filter((punto) => punto.timestamp >= inicioPeriodo && punto.timestamp <= ahora);
    const puntosVisibles = seleccionarPuntosGrafico(puntos);

    chart.data.labels = puntosVisibles.map((punto) => formatearHora(punto.timestamp));
    chart.data.datasets[0].data = puntosVisibles.map((punto) => punto.valor);
    actualizarResumen(puntos, config);
    chart.update();
}

chartMetric.addEventListener("change", () => cambiarGrafico(chartMetric.value));
chartPeriod.addEventListener("change", () => {
    periodoActual = Number(chartPeriod.value);
    renderizarGrafico();
});

actualizarTituloGrafico(metricConfig[chartMetric.value]);
chart.$rangoReferencia = metricConfig[chartMetric.value].rango;
chart.update();

window.actualizarGrafico = function(datos) {
    const timestamp = Date.now();
    const limite = timestamp - periodoMaximo;

    metricKeys.forEach((key) => {
        series[key].push({
            timestamp,
            valor: convertirLectura(datos[key])
        });
        while (series[key].length > 0 && series[key][0].timestamp < limite) {
            series[key].shift();
        }
    });

    if (timestamp - ultimoRenderGrafico < intervaloRenderGrafico) {
        return;
    }

    ultimoRenderGrafico = timestamp;
    renderizarGrafico();
};
