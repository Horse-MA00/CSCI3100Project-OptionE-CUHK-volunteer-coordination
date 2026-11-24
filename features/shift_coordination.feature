Feature: Coordinating volunteer shifts
  A volunteer can find a society's shift, sign up, and receive a place when a
  confirmed volunteer cancels. Only the organizing society can take attendance.

  Scenario: Filling the last place and admitting the first eligible volunteer
    Given two societies and separate organizer and volunteer accounts
    When the first organizer publishes an activity with a one-place shift
    Then a volunteer can find the activity by its society and date
    When Alice registers for the shift
    And Ben registers for the same shift
    Then Alice has a confirmed place and Ben is waitlisted
    When Alice cancels her registration
    Then Ben sees the shift on his personal schedule
    And the first organizer can mark Ben present
    But the other organizer cannot view the roster or change Ben's attendance

  Scenario: Cross-society activities cannot double-book a volunteer
    Given two societies and separate organizer and volunteer accounts
    And two societies offer overlapping shifts
    When Alice registers for the shift
    And Alice requests the overlapping shift
    Then her request is rejected and her first registration stays confirmed
