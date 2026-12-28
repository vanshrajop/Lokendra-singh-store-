[README (3).md](https://github.com/user-attachments/files/36943563/README.3.md)
# Lokendra-singh-store-
[Visit the live store](https://lokendracyclestore.netlify.app/) · Agra, India

I built this website for my family's bicycle shop with AI assistance and deployed it on Netlify. Customers can compare cycles and request a repair before visiting the shop.

## Explore the store

| Section | What customers can do |
| --- | --- |
| **Shop** | Search by model and filter by Mountain, City, Road, Kids, Electric or Gear. Compare prices in rupees, specifications and low-stock labels. |
| **Cart** | Add a cycle or accessory and review selected items. |
| **Service** | Read about workshop services and request a preferred day for a repair. |
| **Visit us** | Find the shop's location, opening hours and phone number. |

**Try the catalogue.** Open **Shop**, select **Mountain** and search for `Hero`. The **Hero Sprint Pro 26T** matches both filters. Clear the search to see the other mountain bikes.

## How repair requests work

The workshop asks for three details. The example below uses fictional data.

| Field | Example | Why the workshop needs it |
| --- | --- | --- |
| Your name | Sample Rider | Identify the request |
| Cycle and problem | Hero 26T, rear brake slipping | Help the mechanic prepare for the repair |
| Preferred day | 15 January 2027 | Check the requested date against workshop availability |

Selecting **Request slot** tells the shop which day the customer prefers. The workshop still needs to confirm availability.

## How Netlify handles data

Netlify delivers the website to the browser. To keep a repair request after the customer closes the page, the application must also send it to a storage service.

### Example using Netlify Database

[Netlify Database](https://docs.netlify.com/build/data-and-storage/netlify-database/) provides managed PostgreSQL. Netlify sets up the database and supports applying changes to its tables during deployment. The application defines the fields, decides when to save a record and controls who can read it.

A repair request could follow this sequence. The example uses illustrative names because the public site does not expose its storage configuration.

1. **Collect.** When the customer selects **Request slot**, the browser sends the three fields to a server-side function.
2. **Validate.** The function checks for missing details and invalid dates.
3. **Save.** A parameterised SQL query inserts one row into a table such as `repair_requests`. A unique ID keeps requests separate even when customers share a name.
4. **Respond.** The function returns the request ID after the write succeeds. If saving fails, the page should offer a retry.
5. **Review.** Authorised staff can retrieve the record later using the ID.

### How to identify the storage service

To verify the live setup, match the code behind **Request slot** to the project dashboard.

| Service | What to look for |
| --- | --- |
| [Netlify Database](https://docs.netlify.com/build/data-and-storage/netlify-database/tooling/) | A database under **Data & Storage → Database** and a server-side query that writes the request to a table. |
| [Netlify Forms](https://docs.netlify.com/manage/forms/submissions/) | A workshop form under **Forms** with saved submissions. Netlify collects each entry and lets authorised team members review or export it. |
| [Netlify Blobs](https://docs.netlify.com/build/data-and-storage/netlify-blobs/) | A store with a key for each saved request. The application can use that key to read a JSON record later. |

Keep database credentials on the server. Use fictional records in examples and keep customer submissions, dashboard exports and environment files out of this repository.

---

**Vansh Raj Singh** · [@vanshrajop](https://github.com/vanshrajop)
