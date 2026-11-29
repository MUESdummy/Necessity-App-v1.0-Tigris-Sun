CREATE TABLE `private_email_contacts` (
    `user_id` text PRIMARY KEY NOT NULL,
    `ciphertext` text NOT NULL,
    FOREIGN KEY (`user_id`) REFERENCES `demo_accounts`(`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `email_privacy_keys` (
    `name` text PRIMARY KEY NOT NULL,
    `verifier` text NOT NULL
);
