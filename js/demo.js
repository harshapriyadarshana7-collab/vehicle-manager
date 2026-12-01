/* ============================================================
   Demo data — realistic sample garage so charts have life
   ============================================================ */
(function () {
  'use strict';

  function rand(seed) {
    let s = seed;
    return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  }

  function seed() {
    const T = U.today();
    const d = Store.data;
    const r = rand(42);

    const vehicles = [
      { name: 'Toyota Aqua', regNo: 'CAB-4521', type: 'Car', year: 2017, fuelType: 'Hybrid', tank: 36, eff: 22, daily: 38, price: 309, odo: 68200,
        insuranceExpiry: U.addDays(T, 5), licenseExpiry: U.addDays(T, 64), pucExpiry: U.addDays(T, 140), color: '#6366f1' },
      { name: 'Honda Vezel', regNo: 'CBH-7788', type: 'SUV', year: 2019, fuelType: 'Petrol', tank: 40, eff: 14.5, daily: 45, price: 309, odo: 41850,
        insuranceExpiry: U.addDays(T, 120), licenseExpiry: U.addDays(T, 3), pucExpiry: U.addDays(T, 25), color: '#ec4899' },
      { name: 'Bajaj Pulsar 150', regNo: 'BEX-1209', type: 'Motorcycle', year: 2021, fuelType: 'Petrol', tank: 15, eff: 42, daily: 26, price: 309, odo: 18400,
        insuranceExpiry: U.addDays(T, 210), licenseExpiry: U.addDays(T, 190), pucExpiry: U.addDays(T, -2), color: '#10b981' },
    ];

    vehicles.forEach((cfg, vi) => {
      const id = U.uid() + vi;
      let odo = cfg.odo - Math.round(cfg.daily * 150);
      let date = U.addDays(T, -150);
      const fuel = [];
      while (true) {
        const gap = cfg.type === 'Motorcycle' ? 4 + Math.floor(r() * 4) : 5 + Math.floor(r() * 5);
        date = U.addDays(date, gap);
        if (date > T) break;
        // efficiency slowly varies (season / traffic), with noise
        const dayIndex = 150 + U.daysUntil(date);
        const effNow = cfg.eff * (1 + 0.08 * Math.sin(dayIndex / 18 + vi) + (r() - 0.5) * 0.08);
        const dist = Math.round(gap * cfg.daily * (0.75 + r() * 0.5));
        odo += dist;
        const liters = +(dist / effNow).toFixed(2);
        const price = cfg.price + (dayIndex > 90 ? -6 : 0) + (dayIndex > 120 ? 4 : 0);
        fuel.push({ id: U.uid(), vehicleId: id, date, liters, pricePerL: price, total: Math.round(liters * price), odometer: odo, fullTank: true,
          station: ['Ceypetco – Kollupitiya', 'LIOC – Nugegoda', 'Ceypetco – Rajagiriya', 'Sinopec – Battaramulla'][Math.floor(r() * 4)] });
      }
      d.fuel.push(...fuel);

      const svcInterval = cfg.type === 'Motorcycle' ? 3000 : 5000;
      const s1Odo = odo - Math.round(cfg.daily * 110);
      const s2Odo = odo - Math.round(svcInterval * 0.9);
      d.services.push(
        { id: U.uid(), vehicleId: id, date: U.addDays(T, -110), type: 'Full service', odometer: s1Odo, cost: cfg.type === 'Motorcycle' ? 6500 : 28500, garage: 'AutoMiraj – Colombo 05', notes: 'Oil, oil filter, air filter, brake check' },
        { id: U.uid(), vehicleId: id, date: U.addDays(T, -Math.round(svcInterval * 0.9 / cfg.daily)), type: 'Oil change', odometer: s2Odo, cost: cfg.type === 'Motorcycle' ? 3200 : 14500, garage: 'Quick Lube – Nugegoda', notes: 'Engine oil 0W-20', nextDueKm: s2Odo + svcInterval },
      );
      if (vi === 1) d.services.push({ id: U.uid(), vehicleId: id, date: U.addDays(T, -48), type: 'Tyres', odometer: odo - cfg.daily * 48, cost: 92000, garage: 'Dunlop Tyre Centre', notes: '4 new tyres + alignment' });

      d.vehicles.push({
        id, name: cfg.name, regNo: cfg.regNo, type: cfg.type, year: cfg.year, fuelType: cfg.fuelType, tankCapacity: cfg.tank,
        odometer: cfg.odo - Math.round(cfg.daily * 150), insuranceExpiry: cfg.insuranceExpiry, insuranceProvider: ['Sri Lanka Insurance', 'Allianz', 'Ceylinco'][vi],
        licenseExpiry: cfg.licenseExpiry, pucExpiry: cfg.pucExpiry, serviceIntervalKm: svcInterval, photo: '', color: cfg.color, createdAt: U.addDays(T, -150),
      });
    });

    d.reminders.push(
      { id: U.uid(), vehicleId: d.vehicles[0].id, title: 'Tyre rotation', date: U.addDays(T, 6), repeat: 'none', notes: 'Rotate front/rear', done: false },
      { id: U.uid(), vehicleId: '', title: 'Renew driving licence', date: U.addDays(T, 45), repeat: 'none', notes: 'DMT Werahera', done: false },
    );
    Store.save();
  }

  window.Demo = { seed };
})();
