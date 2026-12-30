from rest_framework import serializers

from .models import Branch, PosTerminal


class BranchSerializer(serializers.ModelSerializer):
    class Meta:
        model = Branch
        fields = (
            'id',
            'code',
            'name',
            'branch_type',
            'kra_pin',
            'etims_cu_serial',
            'mpesa_till_number',
            'location_description',
            'phone_contact',
            'is_active',
        )


class PosTerminalSerializer(serializers.ModelSerializer):
    branch_code = serializers.CharField(source='branch.code', read_only=True)

    class Meta:
        model = PosTerminal
        fields = (
            'id',
            'terminal_code',
            'name',
            'branch_code',
            'device_platform',
            'operator_name',
            'last_heartbeat_at',
            'is_online',
            'pending_outbox_count',
        )
