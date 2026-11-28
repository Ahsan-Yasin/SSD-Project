# Development Activity 2 - Updated Role-Based Interfaces

## Application roles

| Role | Interface and functions |
|---|---|
| Public visitor | Home page and login page |
| Employee | Portal dashboard, profile, balances, announcements, own leave history and own leave cancellation; employee directory |
| HR or Admin | All Employee functions plus Add Employee page and `POST /api/employees` |

## HR and Employee interfaces

- Public visitor: `/` and `/login.html`.
- Employee: `/portal.html` and `/directory.html`.
- HR/Admin: `/portal.html`, `/directory.html` and `/add-employee.html`.

## Authorization behavior

- `requireAuth` protects `/portal.html`, `/directory.html` and module APIs.
- `requireRole("HR", "Admin")` protects `/add-employee.html` and employee creation.
- Leave requests are always created for `req.user.id` from the verified JWT session.
- Leave records and cancellation operations are filtered by the signed-in user's database ID.
- Employee navigation does not expose the Add Employee form as an enabled HR-only operation.

## Frontend state handling

- Invalid input is shown beside the relevant form field.
- Unauthorized API requests redirect to `login.html`.
- Insufficient-role UI operations are disabled or report a permission message.
- Empty and loading states are shown for employee and leave lists.
- Logout clears the server session cookie and returns the user to the public home page.
