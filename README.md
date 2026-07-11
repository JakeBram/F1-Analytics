# F1 Analytics Dashboard

A stunning, real-time analytics dashboard powered by the **OpenF1 API** to visualize lap times, tire stints, and pit stop strategies.

## Features
* **Session Explorer:** Filter sessions by year and country/event.
* **Standings Sidebar:** Select individual drivers with custom team colors to compare their stats.
* **Pace Analysis Chart:** Compare chronological driver lap times side-by-side.
* **Tire Strategy Grid:** Interactive visual stint timeline mapping tire age and compounds.

## How to Run

Since this is a lightweight frontend application using standard browser APIs, it does not require any compile step or npm installation. You can run it instantly using any local HTTP server:

### Option 1: Using Node (npx)
If you have Node.js installed, run:
```bash
npx http-server
```

### Option 2: Using Python
If you have Python installed, run:
```bash
python -m http.server 8000
```

Once the server is running, open [http://localhost:8000](http://localhost:8000) (or the port specified by http-server) in your browser.
