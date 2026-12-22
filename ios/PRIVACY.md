# What leaves the phone

The app never sends a location to Google or Apple. iOS can still send location data to Apple while the app runs, and
no app can prevent that. The app says so before it asks for permission, and in Settings.

## What the app sends

Everything goes to the one server in Settings.

| Data | When |
| --- | --- |
| Exact start and end of a trip | When directions are requested, and again after leaving the route or when a road ahead closes |
| Search text, and the area rounded to two decimals (about 1 km) | While searching |
| A point on the map | When it is pressed for its address |
| Map tile numbers, which show the area on screen | While the map is open |

`ServerOnly` refuses requests to any other host, including those of the map library. Searches and trips are not saved.
Map tiles are cached on the phone, outside iCloud backups, and can be cleared in Settings. The phone's voices speak the
directions without a network.

## What iOS sends to Apple

| Data | Can it be turned off? |
| --- | --- |
| Lookups of nearby Wi-Fi networks and cell towers, to find the position quickly. A [2026 study][study] of one iPhone saw them only while Location Services was on; one lookup also carried the phone's exact position | We found no switch, except turning off Location Services, which also stops navigation |
| GPS position, speed and direction while travelling. [Apple says][apple] this is anonymous and encrypted | Yes: Routing & Traffic |
| Locations of nearby Wi-Fi networks and cell towers, to improve Apple's database | Yes: Improve Location Accuracy |
| Location when an app is opened near a point of interest | Probably Popular Near Me; Apple's page doesn't name the switch |
| Places visited often. Apple says it can't read this | Yes: Significant Locations & Routes |

The switches are in the Settings app under Privacy & Security > Location Services > System Services. Their names come
from [a list for a recent iOS version][switches] and can change. The study did not test whether each switch stops the
data it describes, so neither can we promise that.

[apple]: https://www.apple.com/legal/privacy/data/en/location-services/
[study]: https://arxiv.org/pdf/2610.21597
[switches]: https://www.idownloadblog.com/?p=857773
