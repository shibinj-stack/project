// Initialize map
const map = L.map('map').setView([20, 0], 2);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);

let marker;
let chart;
let lastChartData = null;

// Map click: place marker
map.on('click', function (e) {
  const { lat, lng } = e.latlng;
  if (marker) map.removeLayer(marker);
  marker = L.marker([lat, lng]).addTo(map);
});

// City search
document.getElementById('searchCity').addEventListener('click', async () => {
  const city = document.getElementById('cityInput').value;
  if (!city) return alert('Enter a city');

  const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(city)}`;
  const resp = await fetch(url);
  const data = await resp.json();

  if (data.length === 0) return alert('City not found');

  const { lat, lon } = data[0];
  map.setView([lat, lon], 10);
  if (marker) map.removeLayer(marker);
  marker = L.marker([lat, lon]).addTo(map);
});

// Get weather odds and plot chart
document.getElementById('getWeather').addEventListener('click', async () => {
  if (!marker) return alert('Select a location on the map or enter a city');
  const lat = marker.getLatLng().lat;
  const lon = marker.getLatLng().lng;

  const date = document.getElementById('dateInput').value;
  const variable = document.getElementById('variableSelect').value;
  const threshold = document.getElementById('thresholdInput').value;
  const comparison = document.getElementById('comparisonSelect').value;

  if (!date || !threshold) return alert('Please select date and threshold');

  const payload = { lat, lon, date, variable, threshold, comparison };

  try {
    const resp = await fetch('/api/probability', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await resp.json();

    if (data.error) {
      alert('Error: ' + data.error);
      return;
    }

    const labels = data.samples.map(s => s.year);
    const values = data.samples.map(s => s.value);
    const thresholdVal = Number(threshold);

    lastChartData = { labels, values, thresholdVal, comparison, variableLabel: data.variable_label };

    if (chart) chart.destroy();

    const ctx = document.getElementById('resultsChart').getContext('2d');
    chart = new Chart(ctx, {
      type: 'line',
      data: {
        labels: labels,
        datasets: [
          {
            label: `${data.variable_label} value`,
            data: values,
            borderColor: 'rgba(75,192,192,1)',
            backgroundColor: 'rgba(75,192,192,0.2)',
            fill: true,
            tension: 0.3
          },
          {
            label: `Threshold (${comparison === 'gt' ? '>' : '<'} ${thresholdVal})`,
            data: Array(values.length).fill(thresholdVal),
            borderColor: 'rgba(255,99,132,0.8)',
            borderWidth: 2,
            fill: false,
            pointRadius: 0
          }
        ]
      },
      options: {
        responsive: false,      // fixed size
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'top' },
          title: {
            display: true,
            text: `Weather Odds for ${date} at (${lat.toFixed(2)}, ${lon.toFixed(2)})`
          },
          tooltip: {
            enabled: true,
            callbacks: {
              label: function(context) {
                const val = context.raw;
                const year = context.label;
                const prob = comparison === 'gt' ? (val > thresholdVal ? 'High' : 'Low') : (val < thresholdVal ? 'High' : 'Low');
                return `Year: ${year}, Value: ${val}, Exceeds Threshold: ${prob}`;
              }
            }
          }
        },
        scales: {
          x: { title: { display: true, text: 'Year' } },
          y: { title: { display: true, text: data.variable_label } }
        }
      }
    });

  } catch (err) {
    alert('Error: ' + err);
  }
});

// Download CSV button
document.getElementById('downloadCSV').addEventListener('click', () => {
  if (!lastChartData) return alert('No data to download');

  let csv = 'Year,Value\n';
  lastChartData.labels.forEach((year, i) => {
    csv += `${year},${lastChartData.values[i]}\n`;
  });

  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${lastChartData.variableLabel.replace(/\s+/g,'_')}_line_graph.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
});

// Download PNG button
document.getElementById('downloadPNG').addEventListener('click', () => {
  if (!chart) return alert('No chart to download');
  const canvas = document.getElementById('resultsChart');
  const link = document.createElement('a');
  link.download = `${lastChartData.variableLabel.replace(/\s+/g,'_')}_line_graph.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
});
