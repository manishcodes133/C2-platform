from .provider import VMSProvider
from .mock_provider import MockVMSProvider

# Switch provider here. Replace with MilestoneProvider when ready.
def get_vms_provider() -> VMSProvider:
    return MockVMSProvider()
