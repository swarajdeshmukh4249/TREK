"""Static reference data for the seed script.

Coordinates are approximate (good enough for a map demo, not for navigation).
expected_minutes = minutes from the previous checkpoint, including overnight
camps on multi-day treks.
"""

REGIONS = [
    ("Igatpuri–Akole", "Maharashtra"),
    ("Lonavala–Maval", "Maharashtra"),
    ("Pune Sahyadri", "Maharashtra"),
    ("Garhwal Himalaya", "Uttarakhand"),
    ("Dhauladhar Range", "Himachal Pradesh"),
    ("Kullu Valley", "Himachal Pradesh"),
]

# name, slug, region index, difficulty, max alt, km, days, season, description, checkpoints
# checkpoint: (name, lat, lng, altitude_m, expected_minutes, is_summit)
TREKS = [
    ("Kalsubai Peak", "kalsubai", 0, "moderate", 1646, 6.5, 1, "Jun – Feb",
     "Climb the highest peak in Maharashtra through Bari village, iron ladders "
     "and windswept ridges. Popular in the monsoon, when fog and slippery rock "
     "make checkpoint tracking especially valuable.",
     [("Bari Village", 19.6146, 73.7276, 640, 0, False),
      ("Hanuman Temple", 19.6108, 73.7221, 820, 40, False),
      ("First Iron Ladder", 19.6063, 73.7165, 1150, 60, False),
      ("Well & Tea Stalls", 19.6032, 73.7123, 1420, 50, False),
      ("Kalsubai Summit", 19.6011, 73.7097, 1646, 40, True)]),
    ("Harishchandragad via Pachnai", "harishchandragad", 0, "moderate", 1424, 7.5, 2, "Jun – Mar",
     "Ancient hill fort with the Kedareshwar cave temple, Taramati peak and the "
     "famous Konkan Kada cliff. Overnight camp near the temple.",
     [("Pachnai Village", 19.4155, 73.7920, 750, 0, False),
      ("Mangal Ganga Stream", 19.4040, 73.7860, 980, 70, False),
      ("Harishchandreshwar Temple", 19.3910, 73.7795, 1220, 90, False),
      ("Kedareshwar Cave", 19.3905, 73.7788, 1225, 15, False),
      ("Taramati Peak", 19.3855, 73.7745, 1424, 60, True),
      ("Konkan Kada", 19.3940, 73.7700, 1250, 900, False)]),
    ("Rajmachi Fort from Lonavala", "rajmachi", 1, "easy", 826, 15.0, 1, "Jun – Jan",
     "A long, gentle walk past Tungarli dam and forest hamlets to the twin "
     "forts of Shrivardhan and Manaranjan. Ideal first trek.",
     [("Tungarli Dam", 18.7605, 73.4055, 620, 0, False),
      ("Thakurwadi", 18.7900, 73.4010, 660, 120, False),
      ("Udhewadi Village", 18.8240, 73.3965, 700, 120, False),
      ("Shrivardhan Fort", 18.8290, 73.3985, 826, 40, True)]),
    ("Torna Fort", "torna", 2, "moderate", 1403, 9.0, 1, "Jul – Feb",
     "The first fort Shivaji Maharaj captured. Steep rock sections near Bini "
     "Darwaja and an exposed walk to Zunjar Machi.",
     [("Velhe Village", 18.2860, 73.6405, 680, 0, False),
      ("Torna Base Steps", 18.2810, 73.6300, 1000, 60, False),
      ("Bini Darwaja", 18.2780, 73.6255, 1250, 50, False),
      ("Menghai Devi Temple", 18.2765, 73.6225, 1350, 20, False),
      ("Zunjar Machi", 18.2745, 73.6175, 1403, 30, True)]),
    ("Kedarkantha Winter Trek", "kedarkantha", 3, "moderate", 3810, 20.0, 4, "Dec – Apr",
     "India's favourite snow trek. Pine forests, the frozen Juda Ka Talab lake "
     "and a pre-dawn summit push above 3,800 m where altitude sickness is the "
     "main risk.",
     [("Sankri Base", 31.0795, 78.1890, 1950, 0, False),
      ("Juda Ka Talab", 31.0580, 78.1840, 2780, 300, False),
      ("Kedarkantha Base Camp", 31.0365, 78.1795, 3430, 1380, False),
      ("Kedarkantha Summit", 31.0228, 78.1747, 3810, 900, True),
      ("Hargaon Camp", 31.0450, 78.1950, 3100, 240, False)]),
    ("Triund Ridge", "triund", 4, "easy", 2850, 9.0, 1, "Mar – Dec",
     "A short, steep climb above McLeodganj to a grassy ridge facing the "
     "Dhauladhar wall. Sudden storms are common in the afternoon.",
     [("Dharamkot", 32.2505, 76.3255, 2100, 0, False),
      ("Galu Devi Temple", 32.2545, 76.3365, 2350, 50, False),
      ("Magic View Café", 32.2575, 76.3450, 2600, 70, False),
      ("Triund Top", 32.2593, 76.3537, 2850, 60, True)]),
    ("Hampta Pass Crossover", "hampta-pass", 5, "difficult", 4270, 26.0, 5, "Jun – Sep",
     "Cross from the green Kullu valley into the desert landscape of Lahaul "
     "over a 4,270 m pass. River crossings and fast altitude gain.",
     [("Jobra", 32.2775, 77.2450, 3100, 0, False),
      ("Chika", 32.2795, 77.2680, 3150, 150, False),
      ("Balu Ka Ghera", 32.2815, 77.3070, 3650, 1320, False),
      ("Hampta Pass", 32.2690, 77.3375, 4270, 1380, True),
      ("Shea Goru", 32.2700, 77.3650, 3880, 240, False),
      ("Chatru", 32.3065, 77.4150, 3360, 1320, False)]),
]

# name, region index, base name, lat, lng, members, specialization
RESCUE_TEAMS = [
    ("Igatpuri Mountain Rescue Unit", 0, "Igatpuri", 19.6950, 73.5600, 12, "rock & ladder rescue"),
    ("Rajur Rescue Post", 0, "Rajur", 19.5250, 73.8400, 8, "general"),
    ("Lonavala Hill Rescue Team", 1, "Lonavala", 18.7546, 73.4062, 15, "monsoon & valley rescue"),
    ("Velhe Rescue Post", 2, "Velhe", 18.2880, 73.6400, 8, "general"),
    ("Pune Search & Rescue", 2, "Pune", 18.5204, 73.8567, 20, "search & medical"),
    ("Sankri Alpine Rescue", 3, "Sankri", 31.0780, 78.1880, 10, "snow & altitude"),
    ("Purola Rescue Post", 3, "Purola", 30.8800, 78.0800, 8, "general"),
    ("Dharamshala Rescue Unit", 4, "McLeodganj", 32.2426, 76.3213, 12, "storm & ridge rescue"),
    ("Manali Alpine Rescue", 5, "Manali", 32.2432, 77.1892, 14, "high-altitude & river"),
]

FIRST_NAMES = [
    "Aarav", "Vihaan", "Aditya", "Arjun", "Sai", "Reyansh", "Krishna", "Ishaan", "Rohan", "Kabir",
    "Atharva", "Omkar", "Pranav", "Siddharth", "Yash", "Nikhil", "Tanmay", "Varun", "Harsh", "Kunal",
    "Ananya", "Diya", "Saanvi", "Aditi", "Riya", "Ishita", "Sneha", "Pooja", "Kavya", "Meera",
    "Tanvi", "Shruti", "Neha", "Gauri", "Anushka", "Mrunal", "Sakshi", "Prachi", "Isha", "Nidhi",
]
LAST_NAMES = [
    "Patil", "Deshmukh", "Kulkarni", "Joshi", "Pawar", "Shinde", "Jadhav", "Gaikwad", "More", "Chavan",
    "Sharma", "Verma", "Gupta", "Singh", "Mehta", "Iyer", "Nair", "Reddy", "Rawat", "Negi",
    "Thakur", "Bisht", "Rana", "Kapoor", "Bhosale", "Sawant", "Naik", "Kadam", "Mane", "Apte",
]
CITIES = ["Pune", "Mumbai", "Nashik", "Thane", "Nagpur", "Delhi", "Bengaluru", "Dehradun",
          "Chandigarh", "Hyderabad", "Ahmedabad", "Kolhapur"]
CONDITIONS = ["asthma", "hypertension", "type 1 diabetes", "migraine", "old knee injury", "vertigo"]
ALLERGIES = ["penicillin", "peanuts", "dust", "pollen", "sulfa drugs", "bee stings"]
RELATIONS = ["mother", "father", "spouse", "sibling", "friend"]
CERTIFICATIONS = ["Basic Mountaineering Course", "Advanced Mountaineering Course", "Wilderness First Aid",
                  "Wilderness First Responder", "Search & Rescue Course", "CPR / AED"]

# Trail report templates: condition, title, body, tags, details
TRAIL_REPORTS = [
    ("good", "Trail in great shape", "Clear path all the way, markers visible, water available at the usual points.",
     ["clear", "water-available"], {"visibility": "good", "water_points_ok": True}),
    ("caution", "Slippery rock after rain", "Rock patches near the ladders are very slippery. Wear shoes with grip and use the railings.",
     ["slippery", "monsoon"], {"surface": "wet rock", "recommended_gear": ["grip shoes", "gloves"]}),
    ("caution", "Heavy crowd on weekends", "Long queues at the narrow sections. Start before 6 AM to avoid bottlenecks.",
     ["crowd", "start-early"], {"crowd_level": "heavy", "queue_minutes": 40}),
    ("hazardous", "Small landslide on the path", "Loose debris has covered about 15 m of the trail. A detour exists but is narrow.",
     ["landslide", "detour"], {"landslide_extent_m": 15, "detour_available": True}),
    ("caution", "Stream crossing knee-deep", "Water at the stream crossing is knee-deep and fast after afternoon rain. Cross in the morning.",
     ["river-crossing", "water"], {"water_level": "knee-deep", "safe_crossing_window": "before 11:00"}),
    ("caution", "Leeches in the forest section", "Lots of leeches in the forest stretch. Carry salt and wear long socks.",
     ["leeches", "monsoon"], {"leeches": True}),
    ("hazardous", "Fresh snow above base camp", "30–40 cm of fresh snow above base camp. Microspikes are essential; gaiters recommended.",
     ["snow", "microspikes"], {"snow_depth_cm": 35, "recommended_gear": ["microspikes", "gaiters"]}),
    ("good", "Snow firm and well packed", "Snow trail is packed and easy to follow. Mornings are icy; afternoons get slushy.",
     ["snow", "packed"], {"snow_depth_cm": 20, "best_window": "06:00–11:00"}),
    ("caution", "Thick fog near the summit", "Visibility drops below 20 m near the top. Stay with your group and follow markers.",
     ["fog", "low-visibility"], {"visibility_m": 20}),
    ("closed", "Path closed by forest department", "Section closed for repairs this week. Use the alternate route from the village.",
     ["closure", "alternate-route"], {"closed_until_days": 7, "authority": "forest department"}),
    ("caution", "Strong winds on the ridge", "Gusty winds on the exposed ridge in the afternoon. Keep summits before noon.",
     ["wind", "ridge"], {"wind_kmph": 45}),
    ("good", "New railing installed", "New railing on the steep section makes the climb much safer.",
     ["infrastructure"], {"improvement": "railing", "section": "steep steps"}),
]
