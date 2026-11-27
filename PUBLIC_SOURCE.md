# Public application source

The ZIP and Git bundle contain the same portable source, including the forecast engine, API routes, wallet and settlement logic, data adapters, migrations, tests, and dependency lockfile. A build normalizes archive and commit dates for reproducibility. For setup, test commands, and runtime requirements see docs/DEMO_OPERATIONS.md.

The bundle contains a single root commit on main. To create a checkout, download necessity-source.bundle and run:

    git clone --branch main necessity-source.bundle necessity
    git -C necessity fsck --full

The release builder excludes hosted accounts, customer forecasts, environment secrets, caches, and deployment-specific configuration. Portable binding names live in config/bindings.json. See LICENSE and the adjacent notices for third-party assets.
