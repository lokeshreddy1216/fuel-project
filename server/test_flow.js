// End-to-End lifecycle test for ResQFuel
const BASE = 'http://localhost:5005/api';

async function req(path, method = 'GET', body = null, token = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : null,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`${method} ${path} failed (${res.status}): ${JSON.stringify(data)}`);
  return data;
}

async function run() {
  console.log('🧪 Starting ResQFuel End-to-End Lifecycle Test...\n');

  // 1. Health
  const health = await req('/health');
  console.log('✅ 1. Health check OK:', health.service);

  // Unique suffix for this run
  const rand = Math.floor(Math.random() * 10000);

  // 2. Register Station Owner & Pump
  console.log('📍 2. Registering Petrol Station with Pump Location Pin...');
  const stationReg = await req('/auth/register', 'POST', {
    name: `Rajesh Sharma`,
    email: `station${rand}@test.com`,
    phone: `98765${String(rand).padStart(5, '0')}`,
    password: 'password123',
    role: 'station',
    stationData: {
      stationName: 'HP Fuel Hub Brigade Road',
      brand: 'HPCL',
      address: 'Brigade Road, Central Bangalore',
      latitude: 12.9716,
      longitude: 77.5946,
      petrolPrice: 104.5,
      dieselPrice: 91.0,
      deliveryBaseFee: 40,
      deliveryPerKmFee: 12,
      maxDeliveryKm: 15,
      stationPhone: '080-25588990',
      description: '24/7 Emergency Dispatch Hub'
    }
  });
  const stationToken = stationReg.token;
  const stationId = stationReg.station.id;
  console.log(`✅ Station registered: "${stationReg.station.name}" (ID: ${stationId}) at [12.9716, 77.5946]`);

  // 3. Register Delivery Worker linked to station
  console.log('🛵 3. Registering Delivery Worker linked to station...');
  const workerReg = await req('/auth/register', 'POST', {
    name: `Kiran Kumar`,
    email: `worker${rand}@test.com`,
    phone: `91234${String(rand).padStart(5, '0')}`,
    password: 'password123',
    role: 'worker',
    workerData: {
      stationId: stationId,
      vehicleType: 'motorcycle',
      vehiclePlate: 'KA-01-EF-4422'
    }
  });
  const workerToken = workerReg.token;
  const workerId = workerReg.worker.id;
  console.log(`✅ Worker registered: "${workerReg.user.name}" (Worker ID: ${workerId})`);

  // Set worker available
  await req('/workers/status', 'PATCH', { status: 'available' }, workerToken);
  console.log('✅ Worker marked status: "available"');

  // 4. Register Customer
  console.log('🧍 4. Registering Customer...');
  const custReg = await req('/auth/register', 'POST', {
    name: `Anita Desai`,
    email: `customer${rand}@test.com`,
    phone: `99887${String(rand).padStart(5, '0')}`,
    password: 'password123',
    role: 'customer'
  });
  const customerToken = custReg.token;
  console.log(`✅ Customer registered: "${custReg.user.name}"`);

  // 5. Customer finds nearby stations (Customer at Residency Road: 12.9725, 77.5960)
  console.log('🔍 5. Customer querying nearby petrol stations using Haversine calculation...');
  const nearby = await req('/stations/nearby?lat=12.9725&lng=77.5960&fuel_type=petrol', 'GET', null, customerToken);
  console.log(`✅ Nearby query returned ${nearby.stations?.length} stations. Closest: ${nearby.stations[0]?.name} (${nearby.stations[0]?.distance_km.toFixed(2)} km away, ETA: ${nearby.stations[0]?.estimated_eta_minutes} mins)`);

  // 6. Customer creates emergency refuel order
  console.log('🚨 6. Customer creating emergency order (5 Litres Petrol)...');
  const orderRes = await req('/orders', 'POST', {
    stationId: stationId,
    fuelType: 'petrol',
    quantityLitres: 5,
    customerLat: 12.9725,
    customerLng: 77.5960,
    deliveryAddress: 'Near Mayo Hall, MG Road, Bangalore',
    deliveryNotes: 'Red Honda Activa stranded on roadside',
    paymentMethod: 'upi'
  }, customerToken);
  const orderId = orderRes.order.id;
  console.log(`✅ Order created: #${orderId.slice(0, 8)} | Total: ₹${orderRes.order.total_amount} | Status: ${orderRes.order.status}`);

  // 7. Station accepts order
  console.log('⛽ 7. Station owner accepting order...');
  const acceptRes = await req(`/orders/${orderId}/accept`, 'PATCH', null, stationToken);
  console.log(`✅ Order accepted: Status = ${acceptRes.order.status}`);

  // 8. Station assigns worker
  console.log(`🛵 8. Station assigning worker ${workerId}...`);
  const assignRes = await req(`/orders/${orderId}/assign`, 'PATCH', { workerId }, stationToken);
  console.log(`✅ Order assigned: Status = ${assignRes.order.status}`);

  // 9. Worker marks on the way & broadcasts GPS
  console.log('🚀 9. Worker starting journey (status: on_the_way)...');
  await req(`/orders/${orderId}/status`, 'PATCH', { status: 'on_the_way' }, workerToken);
  
  // Worker live GPS broadcast
  await req('/workers/location', 'POST', {
    latitude: 12.9720,
    longitude: 77.5952,
    heading: 45,
    speed: 28,
    accuracy: 5,
    orderId
  }, workerToken);
  console.log('✅ Worker live GPS ping broadcasted: [12.9720, 77.5952]');

  // 10. Worker marks arrived
  console.log('📍 10. Worker arrived at customer location (status: arrived)...');
  await req(`/orders/${orderId}/status`, 'PATCH', { status: 'arrived' }, workerToken);

  // 11. Customer gets order details including OTP
  const custOrder = await req(`/orders/${orderId}`, 'GET', null, customerToken);
  const secureOtp = custOrder.order.otp;
  console.log(`🔒 11. Customer retrieved handover OTP: [${secureOtp}]`);

  // 12. Worker enters OTP to complete handover
  console.log(`🤝 12. Worker entering OTP [${secureOtp}] to verify delivery...`);
  const deliverRes = await req(`/orders/${orderId}/status`, 'PATCH', { status: 'delivered', otp: secureOtp }, workerToken);
  console.log(`✅ Order delivered successfully! Status = ${deliverRes.order.status}`);

  // 13. Customer completes payment & leaves rating
  console.log('💳 13. Customer confirming UPI payment...');
  await req(`/orders/${orderId}/payment`, 'PATCH', { paymentMethod: 'upi' }, customerToken);
  console.log('⭐ Customer rating order 5 stars...');
  await req(`/orders/${orderId}/rate`, 'PATCH', { rating: 5, review: 'Life saver! Delivered in 8 minutes on MG Road.' }, customerToken);
  console.log('✅ Payment & rating recorded!');

  // 14. Admin verifies audit log
  console.log('👑 14. Admin checking telemetry & stats...');
  const adminReg = await req('/auth/register', 'POST', {
    name: 'Super Admin',
    email: `admin${rand}@test.com`,
    phone: `90000${String(rand).padStart(5, '0')}`,
    password: 'password123',
    role: 'admin'
  });
  const adminStats = await req('/admin/stats', 'GET', null, adminReg.token);
  console.log(`✅ Platform stats: Total Orders = ${adminStats.totalOrders}, Completed = ${adminStats.completedOrders}, Total Litres = ${adminStats.totalLitres}L, Revenue = ₹${adminStats.totalRevenue}`);

  console.log('\n🎉 ALL 14 LIFECYCLE TESTS PASSED PERFECTLY!\n');
}

run().catch(err => {
  console.error('\n❌ Test failed:', err);
  process.exit(1);
});
