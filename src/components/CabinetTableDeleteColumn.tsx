import { Button, Modal, Tooltip } from 'antd'
import { DeleteOutlined } from '@ant-design/icons'
import type { ManagedCabinetRowDto } from '../types/api'
import { useCabinetTableRowAdmin } from './CabinetTableRowAdminContext'

/**
 * Кнопка удаления кабинета в таблице «Кабинеты» (только ADMIN, через row panel).
 */
export function CabinetTableDeleteColumn({ row }: { row: ManagedCabinetRowDto }) {
  const cab = row.cabinet
  const { deleteCabinetMutation } = useCabinetTableRowAdmin()

  return (
    <Tooltip title="Удалить только кабинет (пользователь останется)">
      <Button
        type="link"
        danger
        size="small"
        icon={<DeleteOutlined />}
        loading={deleteCabinetMutation.isPending && deleteCabinetMutation.variables === cab.id}
        onClick={() => {
          Modal.confirm({
            title: 'Удалить кабинет?',
            content: (
              <>
                Кабинет <strong>«{cab.name}»</strong> (ID {cab.id}) будет скрыт сразу.
                Очистка данных займёт несколько минут. Пользователь <strong>{row.sellerEmail}</strong>{' '}
                не удаляется.
              </>
            ),
            okText: 'Удалить',
            okButtonProps: { danger: true },
            cancelText: 'Отмена',
            onOk: () => deleteCabinetMutation.mutateAsync(cab.id),
          })
        }}
      >
        Удалить
      </Button>
    </Tooltip>
  )
}
