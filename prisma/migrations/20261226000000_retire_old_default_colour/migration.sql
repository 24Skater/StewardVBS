-- '#2563eb' was the column default until 20260912000000, which changed the
-- default but not the rows already written with it. '#E8B847' is the VBS colour
-- and means "no church colour", so those rows move to it. From here on, blue in
-- this column is a colour somebody chose.
UPDATE "AppSettings" SET "primaryColor" = '#E8B847' WHERE lower("primaryColor") = '#2563eb';
