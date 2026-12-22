// Fallback coordinates for LCSD venues whose Venue_Latitude / Venue_Longitude
// fields are occasionally blank in SmartPLAY Open Data JSON.
// Matched by Venue_Name_TC or Venue_Name_EN.
const FALLBACK_COORDS = {
  // Common LCSD Turf Soccer Pitches & Recreation Grounds
  "跑馬地遊樂場": [22.2736, 114.1818],
  "Happy Valley Recreation Ground": [22.2736, 114.1818],
  "中山紀念公園": [22.2892, 114.1444],
  "Sun Yat Sen Memorial Park": [22.2892, 114.1444],
  "香港仔運動場": [22.2496, 114.1726],
  "Aberdeen Sports Ground": [22.2496, 114.1726],
  "黃竹坑遊樂場": [22.2509, 114.1714],
  "Wong Chuk Hang Recreation Ground": [22.2509, 114.1714],
  "小西灣運動場": [22.2669, 114.2491],
  "Siu Sai Wan Sports Ground": [22.2669, 114.2491],
  "鰂魚涌公園": [22.2886, 114.2156],
  "Quarry Bay Park": [22.2886, 114.2156],
  "銅鑼灣運動場": [22.2815, 114.1912],
  "Causeway Bay Sports Ground": [22.2815, 114.1912],
  "九龍仔公園": [22.3324, 114.1844],
  "Kowloon Tsai Park": [22.3324, 114.1844],
  "九龍灣公園": [22.3277, 114.2054],
  "Kowloon Bay Park": [22.3277, 114.2054],
  "九龍灣運動場": [22.3257, 114.2072],
  "Kowloon Bay Sports Ground": [22.3257, 114.2072],
  "斧山道運動場": [22.3396, 114.2089],
  "Hammer Hill Road Sports Ground": [22.3396, 114.2089],
  "蒲崗村道公園": [22.3459, 114.2052],
  "Po Kong Village Road Park": [22.3459, 114.2052],
  "摩士公園": [22.3394, 114.1915],
  "摩士三號公園": [22.3396, 114.1912],
  "Morse Park": [22.3394, 114.1915],
  "巴富街運動場": [22.3228, 114.1806],
  "Perth Street Sports Ground": [22.3228, 114.1806],
  "何文田公園": [22.3143, 114.1807],
  "Ho Man Tin Park": [22.3143, 114.1807],
  "京士柏運動場": [22.3095, 114.1753],
  "King's Park Sports Ground": [22.3095, 114.1753],
  "石硤尾公園": [22.3379, 114.1691],
  "Shek Kip Mei Park": [22.3379, 114.1691],
  "深水埗運動場": [22.3347, 114.1526],
  "Sham Shui Po Sports Ground": [22.3347, 114.1526],
  "長沙灣遊樂場": [22.3357, 114.1558],
  "Cheung Sha Wan Playground": [22.3357, 114.1558],
  "大坑東遊樂場": [22.3292, 114.1715],
  "Tai Hang Tung Recreation Ground": [22.3292, 114.1715],
  "櫻桃街公園": [22.3168, 114.1642],
  "Cherry Street Park": [22.3168, 114.1642],
  "晒草灣遊樂場": [22.30435, 114.23304],
  "Sai Tso Wan Recreation Ground": [22.30435, 114.23304],
  "佐敦谷遊樂場": [22.3249, 114.2191],
  "Jordan Valley Playground": [22.3249, 114.2191],
  "牛池灣公園": [22.3365, 114.2134],
  "Ngau Chi Wan Park": [22.3365, 114.2134],
  "沙田運動場": [22.3849, 114.1973],
  "Sha Tin Sports Ground": [22.3849, 114.1973],
  "馬鞍山遊樂場": [22.4265, 114.2308],
  "Ma On Shan Recreation Ground": [22.4265, 114.2308],
  "馬鞍山運動場": [22.4202, 114.2275],
  "Ma On Shan Sports Ground": [22.4202, 114.2275],
  "曾大屋遊樂場": [22.3746, 114.1897],
  "Tsang Tai Uk Recreation Ground": [22.3746, 114.1897],
  "廣福公園": [22.4488, 114.1743],
  "Kwong Fuk Park": [22.4488, 114.1743],
  "大埔運動場": [22.4557, 114.1636],
  "Tai Po Sports Ground": [22.4557, 114.1636],
  "北區運動場": [22.5015, 114.1325],
  "North District Sports Ground": [22.5015, 114.1325],
  "粉嶺遊樂場": [22.4955, 114.1376],
  "Fanling Recreation Ground": [22.4955, 114.1376],
  "將軍澳運動場": [22.3119, 114.2638],
  "Tseung Kwan O Sports Ground": [22.3119, 114.2638],
  "寶翠公園": [22.3238, 114.2543],
  "Po Tsui Park": [22.3238, 114.2543],
  "西貢鄧肇堅運動場": [22.3802, 114.2704],
  "Sai Kung Tang Shiu Kin Sports Ground": [22.3802, 114.2704],
  "葵涌運動場": [22.3578, 114.1243],
  "Kwai Chung Sports Ground": [22.3578, 114.1243],
  "青衣運動場": [22.3563, 114.1086],
  "Tsing Yi Sports Ground": [22.3563, 114.1086],
  "青衣東北公園": [22.3627, 114.1003],
  "Tsing Yi Northeast Park": [22.3627, 114.1003],
  "城門谷運動場": [22.3765, 114.1327],
  "Shing Mun Valley Sports Ground": [22.3765, 114.1327],
  "荃灣海濱公園": [22.3612, 114.1135],
  "Tsuen Wan Riviera Park": [22.3612, 114.1135],
  "屯門鄧肇堅運動場": [22.4046, 113.9722],
  "Tuen Mun Tang Shiu Kin Sports Ground": [22.4046, 113.9722],
  "兆麟運動場": [22.3849, 113.9756],
  "Siu Lun Sports Ground": [22.3849, 113.9756],
  "湖山遊樂場": [22.3752, 113.9647],
  "Wu Shan Recreation Playground": [22.3752, 113.9647],
  "元朗大球場": [22.4426, 114.0209],
  "Yuen Long Stadium": [22.4426, 114.0209],
  "天水圍運動場": [22.4547, 114.0046],
  "Tin Shui Wai Sports Ground": [22.4547, 114.0046],
  "天業路公園": [22.4659, 114.0063],
  "Tin Yip Road Park": [22.4659, 114.0063],
  "東涌北公園": [22.2934, 113.9442],
  "Tung Chung North Park": [22.2934, 113.9442],
  "長洲運動場": [22.2096, 114.0315],
  "Cheung Chau Sports Ground": [22.2096, 114.0315],
  "跑馬地遊樂場(人造草地足球場)": [22.2736, 114.1818],
  "康寧道遊樂場": [22.3177, 114.2225],
  "Hong Ning Road Recreation Ground": [22.3177, 114.2225],
  "石圍角足球場": [22.3774, 114.1225],
  "青衣公園": [22.3569, 114.1047],
  "Tsing Yi Park": [22.3569, 114.1047],
  "啟德車站廣場": [22.3292, 114.1995],
  "Kai Tak Station Square": [22.3292, 114.1995]
};

// District center fallback if an unknown venue still lacks coordinates
const DISTRICT_CENTERS = {
  "中西區": [22.2819, 114.1502],
  "灣仔區": [22.2770, 114.1780],
  "東區": [22.2810, 114.2230],
  "南區": [22.2470, 114.1580],
  "油尖旺區": [22.3130, 114.1690],
  "深水埗區": [22.3310, 114.1610],
  "九龍城區": [22.3280, 114.1880],
  "黃大仙區": [22.3420, 114.1950],
  "觀塘區": [22.3130, 114.2260],
  "葵青區": [22.3560, 114.1260],
  "荃灣區": [22.3710, 114.1140],
  "屯門區": [22.3910, 113.9770],
  "元朗區": [22.4450, 114.0220],
  "北區": [22.4960, 114.1380],
  "大埔區": [22.4500, 114.1680],
  "沙田區": [22.3820, 114.1940],
  "西貢區": [22.3220, 114.2620],
  "離島區": [22.2860, 113.9430]
};

function resolveCoords(venueNameTC, venueNameEN, districtTC, rawLat, rawLng) {
  const lat = parseFloat(rawLat);
  const lng = parseFloat(rawLng);
  if (!Number.isNaN(lat) && !Number.isNaN(lng) && lat > 22.1 && lat < 22.6 && lng > 113.8 && lng < 114.5) {
    return { lat, lng, approx: false };
  }
  const exact = FALLBACK_COORDS[venueNameTC] || FALLBACK_COORDS[venueNameEN];
  if (exact) {
    return { lat: exact[0], lng: exact[1], approx: false };
  }
  for (const [key, coords] of Object.entries(FALLBACK_COORDS)) {
    if ((venueNameTC && venueNameTC.includes(key)) || (venueNameEN && venueNameEN.includes(key))) {
      return { lat: coords[0], lng: coords[1], approx: false };
    }
  }
  const dc = DISTRICT_CENTERS[districtTC];
  if (dc) {
    return { lat: dc[0], lng: dc[1], approx: true };
  }
  return { lat: 22.3193, lng: 114.1694, approx: true };
}

module.exports = { resolveCoords };
