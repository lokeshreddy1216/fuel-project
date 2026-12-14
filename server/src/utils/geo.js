/**
 * Calculate distance between two coordinates in kilometers (Haversine formula)
 */
function haversineDistance(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function toRad(deg) {
  return deg * (Math.PI / 180);
}

/**
 * Estimate delivery time in minutes based on distance
 * Assumes avg delivery speed ~25 km/h in city traffic plus 5 min prep
 */
function estimateETA(distanceKm) {
  const avgSpeedKmh = 25;
  const prepMinutes = 5;
  return Math.ceil((distanceKm / avgSpeedKmh) * 60 + prepMinutes);
}

/**
 * Calculate delivery fee based on distance and station rates
 */
function calcDeliveryFee(distanceKm, baseFee, perKmFee) {
  return parseFloat((baseFee + distanceKm * perKmFee).toFixed(2));
}

/**
 * Generate a random 4-digit OTP
 */
function generateOTP() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

module.exports = { haversineDistance, estimateETA, calcDeliveryFee, generateOTP };
