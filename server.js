const express = require('express');
const axios = require('axios');
const cors = require('cors');
const { stringify } = require('csv-stringify/sync');
const path = require('path');

const app = express();
app.use(express.json());
app.use(cors());
app.use(express.static(path.join(__dirname, 'public')));

const PORT = process.env.PORT || 5003;


// Variable map: friendly keys -> NASA POWER parameter
const VARIABLE_MAP = {
  "T2M_MAX": { power_param: 'T2M_MAX', label: 'Daily maximum temperature (°C)' },
  "T2M_MIN": { power_param: 'T2M_MIN', label: 'Daily minimum temperature (°C)' },
  "T2M": { power_param: 'T2M', label: 'Daily mean temperature (°C)' },
  "PRECTOTCORR": { power_param: 'PRECTOTCORR', label: 'Daily precipitation (mm)' },
  "WS2M": { power_param: 'WS2M', label: 'Daily average wind speed (m/s)' },
  "T2MDEW": { power_param: 'T2MDEW', label: 'Dew point (°C)' },
  "CLRSKY_SFC_SW_DWN": { power_param: 'CLRSKY_SFC_SW_DWN', label: 'Clear-sky solar downwards (W/m^2)' }
};

const POWER_BASE = 'https://power.larc.nasa.gov/api/temporal/daily/point';

async function fetchPowerDaily(lat, lon, startYear, endYear, param) {
  const params = {
    start: String(startYear),
    end: String(endYear),
    latitude: String(lat),
    longitude: String(lon),
    parameters: param,
    community: 'AG',
    format: 'JSON',
    tempAverage: 'DAILY'
  };
  const resp = await axios.get(POWER_BASE, { params, timeout: 30000 });
  return resp.data;
}

app.post('/api/probability', async (req, res) => {
  try {
    const body = req.body;
    const lat = parseFloat(body.lat);
    const lon = parseFloat(body.lon);
    const date = new Date(body.date); // ISO date (yyyy-mm-dd)
    const month = date.getUTCMonth() + 1;
    const day = date.getUTCDate();
    const varKey = body.variable;
    const threshold = Number(body.threshold);
    const comparison = body.comparison || 'gt'; // 'gt' or 'lt'
    const startYear = Number(body.start_year || 1981);
    const endYear = Number(body.end_year || (new Date()).getUTCFullYear() - 1);

    if (!VARIABLE_MAP[varKey]) {
      return res.status(400).json({ error: 'Unknown variable key' });
    }

    const powerParam = VARIABLE_MAP[varKey].power_param;

    const payload = await fetchPowerDaily(lat, lon, startYear, endYear, powerParam);

    const dailyValues = payload.properties && payload.properties.parameter && payload.properties.parameter[powerParam];
    if (!dailyValues) return res.status(500).json({ error: 'Unexpected POWER response structure' });

    const matched = [];
    Object.entries(dailyValues).forEach(([ymd, val]) => {
      if (val === null || val === undefined) return;
      if (ymd.length !== 8) return;
      const y = Number(ymd.slice(0, 4));
      const m = Number(ymd.slice(4, 6));
      const d = Number(ymd.slice(6, 8));
      if (m === month && d === day) {
        matched.push({ year: y, date: `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`, value: Number(val) });
      }
    });

    if (matched.length === 0) return res.status(404).json({ error: 'No matching daily records found for that date in range.' });

    let exceedCount;
    if (comparison === 'gt') exceedCount = matched.filter(m => m.value > threshold).length;
    else exceedCount = matched.filter(m => m.value < threshold).length;

    const total = matched.length;
    const probability = exceedCount / total;

    const csv = stringify(matched, { header: true, columns: { year: 'year', date: 'date', value: 'value' } });

    return res.json({
      variable_label: VARIABLE_MAP[varKey].label,
      lat, lon, month, day,
      start_year: startYear,
      end_year: endYear,
      total_years: total,
      exceed_count: exceedCount,
      probability,
      samples: matched,
      csv
    });

  } catch (err) {
    console.error(err && err.toString());
    return res.status(500).json({ error: 'Server error', details: err && err.toString() });
  }
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});
