// ShuntDlg.cpp : implementation file
//

#include "stdafx.h"
#include "TestTcpIp.h"
#include "ShuntDlg.h"


// CShuntDlg dialog

IMPLEMENT_DYNAMIC(CShuntDlg, CDialog)
CShuntDlg::CShuntDlg(int nDevice, int nPoint, CWnd* pParent /*=NULL*/)
	: CDialog(CShuntDlg::IDD, pParent)
	, m_nDevice(nDevice>0?nDevice:1)
	, m_nPoint(nPoint)
	, m_bShuntAlarm(FALSE)
	, m_bShuntSuprv(FALSE)
{
}

CShuntDlg::~CShuntDlg()
{
}

void CShuntDlg::DoDataExchange(CDataExchange* pDX)
{
	CDialog::DoDataExchange(pDX);
	DDX_Text(pDX, IDC_DEVICE, m_nDevice);
	DDV_MinMaxInt(pDX, m_nDevice, 0, 200);
	DDX_Control(pDX, IDC_DEVICE_SPN, m_spnDevice);
	DDX_Text(pDX, IDC_POINT, m_nPoint);
	DDV_MinMaxInt(pDX, m_nPoint, 1, 128);
	DDX_Control(pDX, IDC_POINT_SPN, m_spnPoint);
	DDX_Check(pDX, IDC_ALARM, m_bShuntAlarm);
	DDX_Check(pDX, IDC_SUPRV, m_bShuntSuprv);
}


BEGIN_MESSAGE_MAP(CShuntDlg, CDialog)
END_MESSAGE_MAP()


// CShuntsDlg message handlers

BOOL CShuntDlg::OnInitDialog()
{
	CDialog::OnInitDialog();

	m_spnDevice.SetRange(0, 200 );
	m_spnPoint.SetRange(1, 128 );

	return TRUE;  // return TRUE unless you set the focus to a control
	// EXCEPTION: OCX Property Pages should return FALSE
}

void CShuntDlg::OnBnClickedSet()
{
	UpdateData( true );
	EndDialog( 1 );
}

void CShuntDlg::OnBnClickedClear()
{
	UpdateData( true );
	EndDialog( 0 );
}
