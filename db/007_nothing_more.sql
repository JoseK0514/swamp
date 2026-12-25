-- The day the owner said that a finished job has nothing more to bill, such as one that cost less than approved.

alter table orders add column settled date;
