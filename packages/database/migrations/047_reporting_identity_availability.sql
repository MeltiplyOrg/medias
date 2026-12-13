-- meltiply-release-phase: expand
-- Reporting consent can be stored before a deployment has a usable reporting
-- destination. The installation identifier is therefore minted only when a
-- report can actually be sent, which the database cannot enforce because
-- destination availability is deployment configuration rather than stored
-- policy state.

ALTER TABLE reporting_preferences
    DROP CONSTRAINT reporting_preferences_identity_check;
